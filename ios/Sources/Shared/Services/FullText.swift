import Foundation

/// The whole article when a feed only sends a summary: fetch the page and keep the paragraphs of its main block
/// (the `<article>` or `<main>` with the most text), as plain text, and the photos in its figures between them, so
/// nothing from the page runs or styles the reader. Same rule as `web/fulltext.js`.
/// ponytail: paragraphs and photos only, no captions or links from the page; Open original stays.
enum FullText {
    enum Block {
        case text(String), picture(URL)
        var text: String { if case .text(let s) = self { s } else { "" } }
        var picture: URL? { if case .picture(let u) = self { u } else { nil } }
    }

    static func paragraphs(inHTML page: String) -> [String] {
        story(inHTML: page).map(\.text).filter { !$0.isEmpty }
    }

    /// The story in order, its paragraphs and photos. `lead` is the picture the reader already shows on top.
    static func story(inHTML page: String, at base: URL? = nil, lead: URL? = nil) -> [Block] {
        // menus, sidebars, footers and forms are not the story; neither is any line the page repeats
        let html = page.replacing(/(?s)<(nav|aside|footer|header|form)\b[^>]*>.*?<\/\1>/.ignoresCase(), with: "")
            // a figure becomes one bare tag, so its caption is never read as a paragraph
            .replacing(/(?s)<figure\b[^>]*>(.*?)<\/figure>/.ignoresCase()) { m in
                picture(inFigure: String(m.output.1), at: base).map { "<figure src=\"\(escape($0.absoluteString))\">" } ?? ""
            }
        let mains = html.matches(of: /(?s)<(article|main)\b[^>]*>(.*?)<\/\1>/.ignoresCase()).map { String($0.output.2) }
        func blocks(_ s: String) -> [Block] {
            s.matches(of: /(?s)<figure src="([^"]*)">|<p\b[^>]*>(.*?)<\/p>/.ignoresCase()).compactMap { m -> Block? in
                if let src = m.output.1 { return URL(string: String(src).decodingEntities).map { Block.picture($0) } }
                let text = String(m.output.2 ?? "").plainText
                return text.count > 60 ? Block.text(text) : nil
            }
        }
        let seen = Dictionary(blocks(html).map { ($0.text, 1) }, uniquingKeysWith: +)
        func once(_ list: [Block]) -> [Block] { list.filter { $0.picture != nil || seen[$0.text] == 1 } }
        func size(_ list: [Block]) -> Int { list.reduce(0) { $0 + $1.text.count } }
        var best = mains.map { once(blocks($0)) }.max { size($0) < size($1) } ?? []
        if size(best) == 0 { best = once(blocks(html)) }
        while best.last?.picture != nil { best.removeLast() }   // pictures after the last paragraph are other stories' cards
        var shown = Set<String>()
        if let lead { shown.insert(key(lead)) }
        return best.filter { block in
            guard let url = block.picture else { return true }
            return shown.insert(key(url)).inserted
        }
    }

    /// A figure's first real picture, over https: never a lazy loader's stand-in.
    private static func picture(inFigure figure: String, at base: URL?) -> URL? {
        for m in figure.matches(of: /<img\b[^>]*>/.ignoresCase()) {
            let tag = String(m.output)
            let sources = [tag.firstMatch(of: /\sdata-(?:lazy-)?src=["']([^"']+)["']/.ignoresCase()),
                           tag.firstMatch(of: /\ssrc=["']([^"']+)["']/.ignoresCase())].compactMap { $0.map { String($0.output.1).decodingEntities } }
            for source in sources {
                guard let url = URL(string: source, relativeTo: base)?.absoluteURL, url.scheme == "https" || url.scheme == "http",
                      !url.absoluteString.contains(/placeholder|spacer/.ignoresCase()) else { continue }
                return URL(string: url.absoluteString.replacing(/^http:/, with: "https:"))
            }
        }
        return nil
    }

    /// One picture at any size has one key, so the lead photo does not show again in the story.
    private static func key(_ url: URL) -> String {
        let path = HiRes.upsize(url).path
        // a resizer: only its query tells pictures apart
        guard path.contains(/\.(jpe?g|png|gif|webp|avif)$/.ignoresCase()) else { return url.absoluteString }
        return path.replacing(/^\/(ace\/\w+|news)\/\d+\//, with: "/").replacing(/\.webp$/, with: "")
            .replacing(/-\d+x\d+(\.\w+)$/) { String($0.output.1) }
    }

    private static func escape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
    }

    /// The page's og:description or meta description, as plain text.
    static func summary(inHTML page: String) -> String? {
        for m in page.matches(of: /<meta\b[^>]*>/.ignoresCase()) {
            let tag = String(m.output)
            guard tag.contains(/(property|name)="(og:)?description"/),
                  let c = tag.firstMatch(of: /content="([^"]*)"/) else { continue }
            return String(c.output.1).plainText
        }
        return nil
    }

    /// The entry with the page's text as its body, or nil when the page has no more than the feed did.
    static func fill(_ entry: JournalEntry) async -> JournalEntry? {
        // an episode's show notes are its page; there is nothing more to read
        guard entry.readingTime == nil, entry.audioURL == nil, let url = URL(string: entry.url),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let html = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else { return nil }
        var found = story(inHTML: html, at: url, lead: entry.imageURL)
        if found.map(\.text).joined(separator: " ").split(separator: " ").count < 150 {
            // no article body (a paper's abstract page, a repo): the page's own summary, when it says enough
            guard let d = summary(inHTML: html), d.split(separator: " ").count >= 25 else { return nil }
            found = [.text(d)]
        }
        let body = found.map { block -> String in
            switch block {
            case .text(let s): "<p>\(escape(s))</p>"
            case .picture(let u): "<p><img src=\"\(escape(u.absoluteString))\" alt=\"\" onerror=\"this.parentNode.remove()\"></p>"
            }
        }.joined()
        var full = JournalEntry(title: entry.title, url: entry.url, date: entry.date, htmlContent: body)
        full.sourceTitle = entry.sourceTitle
        full.imageURL = entry.imageURL
        return full
    }
}

#if DEBUG
func fullTextDemo() {
    let long = String(repeating: "This sentence is part of the real story and runs long. ", count: 2)
    let page = "<html><body><nav><p>\(long) menu</p></nav><article><p>\(long)one</p><p>short</p><p>\(long)two</p>"
        + "<p>\(long)signup</p><p>\(long)signup</p></article>"
        + "<aside><article><p>\(long)related</p></article></aside></body></html>"
    let found = FullText.paragraphs(inHTML: page)
    assert(found.count == 2 && found[0].hasSuffix("one") && found[1].hasSuffix("two"), "full text picks the main article")
    let photos = "<article><figure><img src=\"https://x.com/lead-300x200.jpg\"></figure><p>\(long)one</p>"
        + "<figure><img src=\"/placeholder.png\"><img src=\"/a.jpg?w=1&amp;h=2\"><figcaption><p>\(long)caption</p></figcaption></figure>"
        + "<p>\(long)two</p><figure><img src=\"/other.jpg\"></figure></article>"
    let story = FullText.story(inHTML: photos, at: URL(string: "https://x.com/s"), lead: URL(string: "https://x.com/lead.jpg"))
    assert(story.count == 3 && story[1].picture?.absoluteString == "https://x.com/a.jpg?w=1&h=2" && story[2].text.hasSuffix("two"),
           "full text keeps the story's photos in place, without the lead, captions or other stories' cards")
    assert("Kong&#x27;s <b>law</b> &rsquo;x&rsquo; &amp;lt;".plainText == "Kong's law \u{2019}x\u{2019} &lt;", "body text decodes every entity once")
}
#endif
