import Foundation

/// Saved stories and reading history, kept whole (body included) so a saved story still opens with no network.
/// Apple News keeps both under Following; Bugle keeps them at the top of Feeds. Mirrors web/library.js.
@MainActor
final class Library: ObservableObject {
    @Published private(set) var saved: [JournalEntry] = []
    @Published private(set) var history: [JournalEntry] = []   // newest first
    private static let historyCap = 200

    private struct Stored: Codable { var saved: [JournalEntry]; var history: [JournalEntry] }
    private let file: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("library.json")
    }()

    init() {
        // Room on disk for pictures (CachedImage reads it first); the default cache is a few megabytes.
        URLCache.shared = URLCache(memoryCapacity: 32 << 20, diskCapacity: 256 << 20)
        if let data = try? Data(contentsOf: file) {
            if let s = try? JSONDecoder().decode(Stored.self, from: data) {
                saved = s.saved; history = s.history
            } else {
                // Keep a copy of a file we cannot read, so the next save cannot destroy it.
                try? FileManager.default.copyItem(at: file, to: file.appendingPathExtension("unreadable-\(Int(Date().timeIntervalSince1970))"))
            }
        }
    }

    func isSaved(_ e: JournalEntry) -> Bool { saved.contains { $0.id == e.id } }
    func isRead(_ e: JournalEntry) -> Bool { cleared.contains(e.id) || history.contains { $0.id == e.id } }

    /// Stories cleared with Mark All Read: read, but kept out of History so Your Reading only counts what you opened.
    @Published private(set) var cleared = Set(UserDefaults.standard.stringArray(forKey: "cleared") ?? [])

    func markAllRead(_ entries: [JournalEntry]) {
        let now = Set(entries.map(\.id))
        // ponytail: past 3000, keep only what is loaded now; older stories have left the feeds anyway
        cleared = cleared.count > 3000 ? now : cleared.union(now)
        UserDefaults.standard.set(Array(cleared), forKey: "cleared")
    }

    func toggleSave(_ e: JournalEntry) {
        if isSaved(e) { saved.removeAll { $0.id == e.id } } else {
            saved.insert(e, at: 0)
            // into the disk cache, where CachedImage looks first, so the picture shows offline
            if let u = e.imageURL { Task { _ = try? await URLSession.shared.data(for: URLRequest(url: u, cachePolicy: .returnCacheDataElseLoad)) } }
        }
        write()
    }

    func markRead(_ e: JournalEntry) {
        history.removeAll { $0.id == e.id }
        history.insert(e, at: 0)
        if history.count > Self.historyCap { history.removeLast(history.count - Self.historyCap) }
        write()
    }

    func clearHistory() { history = []; write() }

    /// An account sync: stories saved or read on another device join the lists (Account.sync).
    func merge(saved more: [JournalEntry], history read: [JournalEntry]) {
        saved += more.filter { !isSaved($0) }
        history = (history + read.filter { !isRead($0) }).sorted { $0.date > $1.date }.prefix(Self.historyCap).map { $0 }
        write()
    }

    private func write() {
        try? JSONEncoder().encode(Stored(saved: saved, history: history)).write(to: file, options: .atomic)
        #if !os(watchOS)
        Spotlight.index(saved + history.prefix(50))
        #endif
    }
}

/// A list of words kept as one newline-joined string in UserDefaults: topics you follow ("topics", chips on Home)
/// and outlets or words you muted ("muted"). Mirrors wordList in web/library.js.
enum Topics {
    static func list(_ raw: String) -> [String] { raw.split(separator: "\n").map(String.init) }
    static func has(_ t: String, in raw: String) -> Bool { list(raw).contains { $0.caseInsensitiveCompare(t) == .orderedSame } }
    /// Follows `t`, or unfollows it in any case ("ai" unfollows "AI").
    static func toggled(_ t: String, in raw: String) -> String {
        let l = list(raw), kept = l.filter { $0.caseInsensitiveCompare(t) != .orderedSame }
        return (kept.count < l.count ? kept : l + [t]).joined(separator: "\n")
    }
}

/// "Now", "12m ago", "3h ago", "Yesterday", then a date. Undated entries (sorted to the bottom) show nothing.
/// Mirrors `ago()` in web/reader.js.
enum RelativeTime {
    static func short(_ date: Date, now: Date = Date()) -> String {
        guard date > .distantPast.addingTimeInterval(1) else { return "" }
        let s = now.timeIntervalSince(date)
        if s < 60 { return String(localized: "Now") }
        if s < 3600 { return String(localized: "\(Int(s / 60))m ago") }
        if s < 86400 { return String(localized: "\(Int(s / 3600))h ago") }
        if Calendar.current.isDateInYesterday(date) { return String(localized: "Yesterday") }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }
}

#if DEBUG
func relativeTimeDemo() {
    let now = Date()
    // in the device's language, so a launch in Hebrew checks the Hebrew
    assert(RelativeTime.short(now.addingTimeInterval(-30), now: now) == String(localized: "Now"))
    assert(RelativeTime.short(now.addingTimeInterval(-600), now: now) == String(localized: "\(10)m ago"))
    assert(RelativeTime.short(now.addingTimeInterval(-7200), now: now) == String(localized: "\(2)h ago"))
    assert(RelativeTime.short(.distantPast, now: now) == "")
    assert(Topics.toggled("AI", in: "") == "AI")
    assert(Topics.toggled("ai", in: "Canada\nAI") == "Canada")
    assert(Topics.toggled("Apple", in: "Canada") == "Canada\nApple")
    let e = JournalEntry(title: "Canucks lose again", url: "u", date: now, htmlContent: "", sourceTitle: "The Province")
    assert(Coverage.isMuted(e, ["the province"]) && Coverage.isMuted(e, ["CANUCKS"]) && !Coverage.isMuted(e, ["BBC"]))
    assert(FeedParser.sharpen(URL(string: "https://ichef.bbci.co.uk/ace/standard/240/a.jpg")!)?.absoluteString == "https://ichef.bbci.co.uk/ace/standard/976/a.jpg")
    assert(FeedParser.sharpen(URL(string: "https://nypost.com/wp-content%2Fuploads%2Fa.jpg?w%3D1024")!)?.absoluteString == "https://nypost.com/wp-content/uploads/a.jpg?w=1024")
}
#endif
