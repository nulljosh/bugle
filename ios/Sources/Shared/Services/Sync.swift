import Foundation

/// What to send and what to change when an account syncs. Pure; mirrors web/sync.js, where test-sync.mjs covers the same rules.
/// Everything you keep is one item on the server (jaybulb-api items): "feed/<url>", "saved/<url>", "topic/<word>", "mute/<word>".
struct SyncState: Codable {
    struct Item { var kind: String; var id: String; var data: [String: String]?; var seq = 0; var key: String { kind + "/" + id } }

    var user: String
    var mark = 0                      // the newest version pulled
    var seq: [String: Int] = [:]      // the version last seen of each item
    var base: Set<String> = []        // what this device and the account last agreed on
    var first = true

    /// The server's items: which to add here and which to remove. On a first sync a removal made elsewhere wins over this device's starter list.
    mutating func take(_ items: [Item], local: [String: Item], first: Bool) -> (add: [Item], remove: [Item]) {
        var add: [Item] = [], remove: [Item] = []
        for it in items {
            let k = it.key, here = local[k] != nil, agreed = base.contains(k)
            seq[k] = it.seq
            if it.data == nil { if here && (agreed || first) { remove.append(it) }; base.remove(k) }
            else if here { base.insert(k) }
            else if !agreed { add.append(it); base.insert(k) }   // agreed but not here: removed here, send() says so
        }
        return (add, remove)
    }

    /// Rows an older app wrote to the old list: only what the account has never seen as an item, or a removal would come back.
    func old(_ items: [Item], local: [String: Item]) -> [Item] {
        items.filter { local[$0.key] == nil && seq[$0.key] == nil && !base.contains($0.key) }
    }

    func send(_ local: [String: Item]) -> [Item] {
        local.values.filter { !base.contains($0.key) }.map { var i = $0; i.seq = seq[$0.key] ?? 0; return i }
            + base.filter { local[$0] == nil }.map { k in
                let at = k.firstIndex(of: "/")!
                return Item(kind: String(k[..<at]), id: String(k[k.index(after: at)...]), data: nil, seq: seq[k] ?? 0)
            }
    }

    mutating func sent(_ items: [Item], saved: [(key: String, seq: Int)]) {
        let gone = Set(items.filter { $0.data == nil }.map(\.key))
        for s in saved { seq[s.key] = s.seq; if gone.contains(s.key) { base.remove(s.key) } else { base.insert(s.key) } }
    }
}
