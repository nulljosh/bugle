import Foundation
import Security

/// An optional Bugle account on jaybulb-api (api.jaybulb.com), the fleet's shared auth (Joshua 2026-10-25:
/// "add accounts support, register/login, in settings"). It does one job: your followed feeds follow you to every
/// device and the web reader. Reading never needs it. The refresh token sits in the Keychain; the access token
/// lives in memory and is renewed from it. Mirrors the account code in web/reader.js.
@MainActor
final class Account: ObservableObject {
    static let api = URL(string: "https://api.jaybulb.com")!
    static let confirmPage = "https://bugle.jaybulb.com/"

    @Published private(set) var email: String?
    @Published var busy = false
    @Published var message: String?
    private var userID: String?
    private var access: String?

    init() {
        if let saved = Keychain.read() { email = saved.email; userID = saved.id }
    }

    var signedIn: Bool { email != nil }
    /// Set when a sign-in lands with nothing followed (a new account): Home asks what you follow (TopicPicker).
    @Published var askTopics = false

    func signUp(email: String, password: String) async {
        await run {
            _ = try await self.call("POST", "/auth/signup", body: ["email": email, "password": password, "redirect_to": Self.confirmPage])
            self.message = "Check \(email) for a link to confirm your account, then sign in."
        }
    }

    func signIn(email: String, password: String, store: FeedStore) async {
        await run {
            let session = try await self.call("POST", "/auth/token?grant_type=password", body: ["email": email, "password": password])
            try self.keep(session)
            try await self.sync(store)
            if (UserDefaults.standard.string(forKey: "topics") ?? "").isEmpty { self.askTopics = true }
        }
    }

    func resetPassword(email: String) async {
        await run {
            _ = try await self.call("POST", "/auth/recover", body: ["email": email, "redirect_to": Self.confirmPage])
            self.message = "If \(email) has an account, a reset link is on its way."
        }
    }

    func signOut() async {
        _ = try? await authed("POST", "/auth/logout")
        forget()
    }

    func deleteAccount() async {
        await run {
            _ = try await self.authed("DELETE", "/auth/user")
            self.forget()
            self.message = "Your account and its synced feeds are deleted. Your feeds stay on this device."
        }
    }

    /// Saved stories and history sync too (EntryListView hands it over); topics and mutes live in UserDefaults.
    weak var library: Library?

    // MARK: sync

    private static let stateKey = "bugle.sync"
    private var running: Task<Void, Error>?
    private var again = false

    /// Your feeds, saved stories, topics and mutes as items (Sync.swift), so adding and removing both reach every device.
    /// Reading history stays one joined list: it only grows. Mirrors sync() in web/account.js.
    /// One at a time; a change made while one runs gets its own turn after it.
    func sync(_ store: FeedStore) async throws {
        if let running { again = true; return try await running.value }
        let task = Task { repeat { again = false; try await syncOnce(store) } while again && signedIn }
        running = task
        defer { running = nil }
        try await task.value
    }

    private func here(_ store: FeedStore) -> [String: SyncState.Item] {
        let word = { (key: String) in Topics.list(UserDefaults.standard.string(forKey: key) ?? "") }
        return Dictionary(Self.items(feeds: store.feeds.map { ["title": $0.title, "url": $0.url] }, saved: (library?.saved ?? []).map(Self.light),
                                     topics: word("topics"), muted: word("muted")).map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
    }

    private static func items(feeds: [[String: String]], saved: [[String: String]], topics: [String], muted: [String]) -> [SyncState.Item] {
        let all = feeds.map { SyncState.Item(kind: "feed", id: $0["url"] ?? "", data: $0) }
            + saved.map { SyncState.Item(kind: "saved", id: $0["url"] ?? "", data: $0) }
            + topics.map { SyncState.Item(kind: "topic", id: $0.lowercased(), data: ["word": $0]) }
            + muted.map { SyncState.Item(kind: "mute", id: $0.lowercased(), data: ["word": $0]) }
        return all.filter { !$0.id.isEmpty && $0.id.utf16.count <= 2000 && ((try? JSONEncoder().encode($0.data).count) ?? .max) <= 8000 }
    }

    private func apply(_ add: [SyncState.Item], _ remove: [SyncState.Item], to store: FeedStore) {
        var feeds = store.feeds
        for it in add {
            switch it.kind {
            case "feed": if let t = it.data?["title"], !feeds.contains(where: { $0.url == it.id }) { feeds.append(Feed(title: t, url: it.id)) }
            case "saved": library?.merge(saved: Self.entries([it.data ?? [:]]), history: [])
            default: Self.setWord(it, on: true)
            }
        }
        for it in remove {
            switch it.kind {
            case "feed": feeds.removeAll { $0.url == it.id }
            case "saved": if let e = library?.saved.first(where: { $0.url == it.id }) { library?.toggleSave(e) }
            default: Self.setWord(it, on: false)
            }
        }
        if feeds != store.feeds { store.feeds = feeds }
    }

    private static func setWord(_ it: SyncState.Item, on: Bool) {
        guard let key = ["topic": "topics", "mute": "muted"][it.kind] else { return }
        let word = it.data?["word"] ?? it.id, raw = UserDefaults.standard.string(forKey: key) ?? ""
        if Topics.has(word, in: raw) != on { UserDefaults.standard.set(Topics.toggled(word, in: raw), forKey: key) }
    }

    private func rpc(_ name: String, _ body: [String: Any], for user: String) async throws -> [String: Any] {
        let out = try await authed("POST", "/rpc/" + name, body: body.merging(["app": "bugle"]) { a, _ in a }) as? [String: Any]
        guard userID == user, let out else { throw APIError(text: "Unexpected answer from the server.") }   // signed out meanwhile
        return out
    }

    private static func parse(_ any: Any?) -> [SyncState.Item] {
        (any as? [[String: Any]] ?? []).compactMap { d in
            guard let kind = d["kind"] as? String, let id = d["id"] as? String, let seq = d["seq"] as? Int else { return nil }
            let gone = d["deleted"] as? Bool ?? false
            return .init(kind: kind, id: id, data: gone ? nil : (d["data"] as? [String: Any] ?? [:]).compactMapValues { $0 as? String }, seq: seq)
        }
    }

    private func syncOnce(_ store: FeedStore) async throws {
        // Without the library a sync would read every saved story as removed.
        guard let me = userID, let library else { return }
        var state = UserDefaults.standard.data(forKey: Self.stateKey).flatMap { try? JSONDecoder().decode(SyncState.self, from: $0) }
            .flatMap { $0.user == me ? $0 : nil } ?? SyncState(user: me)
        var more = true
        while more {
            let got = try await rpc("items_pull", ["since": state.mark], for: me)
            let r = state.take(Self.parse(got["items"]), local: here(store), first: state.first)
            apply(r.add, r.remove, to: store)
            state.mark = got["seq"] as? Int ?? state.mark
            more = got["more"] as? Bool ?? false
        }
        // apps from before items still write the old row: take what is new in it
        let row = (try await authed("GET", "/rest/coranto_sync") as? [[String: Any]])?.first ?? [:]
        guard userID == me else { return }
        apply(state.old(Self.items(feeds: row["feeds"] as? [[String: String]] ?? [], saved: row["saved"] as? [[String: String]] ?? [],
                                   topics: row["topics"] as? [String] ?? [], muted: row["muted"] as? [String] ?? []), local: here(store)), [], to: store)
        library.merge(saved: [], history: Self.entries(row["history"]))
        for _ in 0..<3 {
            var clash = false
            let out = state.send(here(store))
            for start in stride(from: 0, to: out.count, by: 100) {
                let part = Array(out[start..<min(start + 100, out.count)])
                let r = try await rpc("items_push", ["items": part.map { it -> [String: Any] in
                    var d: [String: Any] = ["kind": it.kind, "id": it.id, "base": it.seq]
                    if let data = it.data { d["data"] = data } else { d["deleted"] = true }
                    return d
                }], for: me)
                state.sent(part, saved: (r["saved"] as? [[String: Any]] ?? []).compactMap { d in
                    guard let kind = d["kind"] as? String, let id = d["id"] as? String, let seq = d["seq"] as? Int else { return nil }
                    return (kind + "/" + id, seq)
                })
                let newer = Self.parse(r["conflicts"])
                if !newer.isEmpty {
                    clash = true
                    let t = state.take(newer, local: here(store), first: false)
                    apply(t.add, t.remove, to: store)
                }
            }
            if !clash { break }
        }
        state.first = false
        UserDefaults.standard.set(try? JSONEncoder().encode(state), forKey: Self.stateKey)
        // and keep that old row right for them
        let words = { (key: String) in Topics.list(UserDefaults.standard.string(forKey: key) ?? "") }
        _ = try await authed("POST", "/rest/coranto_sync?on_conflict=id", body: [
            "id": me, "feeds": store.feeds.map { ["title": $0.title, "url": $0.url] }, "saved": library.saved.prefix(200).map(Self.light),
            "history": library.history.prefix(100).map(Self.light), "topics": words("topics"), "muted": words("muted")] as [String: Any],
            headers: ["Prefer": "resolution=merge-duplicates"])
    }

    private static func light(_ e: JournalEntry) -> [String: String] {
        ["title": e.title, "url": e.url, "date": ISO8601DateFormatter().string(from: e.date), "source": e.sourceTitle, "image": e.imageURL?.absoluteString ?? "",
         "audio": e.audioURL?.absoluteString ?? ""]
    }

    private static func entries(_ any: Any?) -> [JournalEntry] {
        (any as? [[String: String]] ?? []).compactMap { d in
            guard let t = d["title"], let u = d["url"] else { return nil }
            return JournalEntry(title: t, url: u, date: d["date"].flatMap { ISO8601DateFormatter().date(from: $0) } ?? .distantPast,
                                htmlContent: "", sourceTitle: d["source"] ?? "", imageURL: d["image"].flatMap { URL(string: $0) },
                                audioURL: d["audio"].flatMap { URL(string: $0) })
        }
    }

    // MARK: plumbing

    private func run(_ work: @escaping () async throws -> Void) async {
        busy = true; message = nil
        do { try await work() } catch { message = (error as? APIError)?.text ?? "Could not reach the server. Try again." }
        busy = false
    }

    private func keep(_ session: Any) throws {
        guard let s = session as? [String: Any], let token = s["access_token"] as? String, let refresh = s["refresh_token"] as? String,
              let user = s["user"] as? [String: Any], let id = user["id"] as? String, let mail = user["email"] as? String else { throw APIError(text: "Unexpected answer from the server.") }
        access = token; userID = id; email = mail
        Keychain.write(.init(id: id, email: mail, refresh: refresh))
    }

    private func forget() {
        access = nil; userID = nil; email = nil
        UserDefaults.standard.removeObject(forKey: Self.stateKey)
        Keychain.clear()
    }

    /// Signed request; renews the access token from the Keychain refresh token once if it is missing or expired.
    private func authed(_ method: String, _ path: String, body: Any? = nil, headers: [String: String] = [:]) async throws -> Any {
        if access == nil { try await renew() }
        do { return try await call(method, path, body: body, headers: headers, token: access) }
        catch let e as APIError where e.status == 401 { try await renew(); return try await call(method, path, body: body, headers: headers, token: access) }
    }

    private func renew() async throws {
        guard let saved = Keychain.read() else { forget(); throw APIError(text: "Please sign in again.", status: 401) }
        do { try keep(try await call("POST", "/auth/token?grant_type=refresh_token", body: ["refresh_token": saved.refresh])) }
        catch { forget(); throw APIError(text: "Please sign in again.", status: 401) }
    }

    struct APIError: Error { var text: String; var status = 0 }

    private func call(_ method: String, _ path: String, body: Any? = nil, headers: [String: String] = [:], token: String? = nil) async throws -> Any {
        var req = URLRequest(url: URL(string: path, relativeTo: Self.api)!, timeoutInterval: 15)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("https://bugle.jaybulb.com", forHTTPHeaderField: "Origin")   // names the app in account emails
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        if let body { req.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, response) = try await URLSession.shared.data(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) ?? [:]
        guard (200..<300).contains(status) else {
            let raw = (json as? [String: Any])?["error"] as? String ?? (json as? [String: Any])?["msg"] as? String
            throw APIError(text: Self.plain(raw, status: status), status: status)
        }
        return json
    }

    /// Server messages in words a person would use.
    private static func plain(_ raw: String?, status: Int) -> String {
        switch raw ?? "" {
        case "Invalid login credentials": return "That email and password don't match."
        case "Email not confirmed": return "Confirm your email first: the link is in your inbox."
        case "slow down": return "Too many tries. Wait a minute and try again."
        case let r where !r.isEmpty: return r.prefix(1).uppercased() + r.dropFirst() + "."
        default: return status == 0 ? "Could not reach the server. Try again." : "Something went wrong (\(status))."
        }
    }
}

/// The saved session: one generic-password item, so it survives relaunch and never lands in a backup in clear text.
private enum Keychain {
    struct Saved: Codable { let id: String; let email: String; let refresh: String }
    private static let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.nulljosh.coranto.account"]

    static func read() -> Saved? {
        var q = base; q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(Saved.self, from: data)
    }

    static func write(_ s: Saved) {
        clear()
        var q = base
        q[kSecValueData as String] = try? JSONEncoder().encode(s)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    static func clear() { SecItemDelete(base as CFDictionary) }
}
