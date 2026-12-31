import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// One story in a list: thumbnail, a title cut to fit, the outlet and how long ago. Swipe left or press and hold
/// to save, share or copy the link. A story you have opened dims, like a read mail. Used by Home, Saved and History.
struct EntryRow: View {
    let entry: JournalEntry
    @ObservedObject var library: Library
    var story: Story? = nil

    @AppStorage("compactList") private var compact = false
    @ScaledMetric(relativeTo: .caption) private var dot = 4.0

    var body: some View {
        let read = library.isRead(entry)
        RowLink(entry: entry) {
            // News-app convention (Mobbin: Yahoo, Artifact, USA Today, NYT, Guardian): the outlet above the
            // headline, text on the left so every title starts on the same edge, the picture on the right.
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Kicker(entry: entry, saved: library.isSaved(entry), sources: story?.publishers ?? 1)
                    FittedTitle(variants: Headline.variants(entry.title, source: entry.sourceTitle), lines: compact ? 2 : 3)
                        .foregroundStyle(read ? .secondary : .primary)
                }
                // unread: a dot in the margin, like Mail, so every title still starts on the same edge
                .overlay(alignment: .topLeading) {
                    if !read { Circle().fill(Color.coral).frame(width: 8, height: 8).offset(x: -14, y: dot).accessibilityHidden(true) }
                }
                Spacer(minLength: 0)
                if !compact {
                    EntryThumbnail(url: entry.imageURL, page: entry.url, source: entry.sourceTitle)
                        .opacity(read ? 0.6 : 1)
                }
            }
            .padding(.vertical, compact ? 2 : 6)
            .accessibilityValue(read ? "" : String(localized: "Unread"))
        }
        .listRowInsets(EdgeInsets(top: 6, leading: 20, bottom: 6, trailing: 20))   // one edge for the card, the photo and every title; room for the dot
        .swipeActions(edge: .trailing) {
            Button { library.toggleSave(entry) } label: {
                Label(library.isSaved(entry) ? "Unsave" : "Save", systemImage: library.isSaved(entry) ? "bookmark.slash" : "bookmark")
            }
            .tint(.green)
        }
        .contextMenu {
            Button { library.toggleSave(entry) } label: {
                Label(library.isSaved(entry) ? "Remove from Saved" : "Save", systemImage: library.isSaved(entry) ? "bookmark.slash" : "bookmark")
            }
            if entry.audioURL != nil {
                Button { Player.shared.start(entry) } label: { Label("Play", systemImage: "play") }
                Button { Player.shared.toggleQueue(entry) } label: {
                    Label(Player.shared.isQueued(entry) ? "Remove from Up Next" : "Add to Up Next", systemImage: "text.line.first.and.arrowtriangle.forward")
                }
                Button { Downloads.shared.toggle(entry) } label: {
                    Label(Downloads.shared.file(entry) != nil ? "Remove Download" : "Download", systemImage: "arrow.down.circle")
                }
            }
            if let url = URL(string: entry.url) {
                ShareLink(item: url)
                Button { Pasteboard.copy(entry.url) } label: { Label("Copy Link", systemImage: "link") }
                Link(destination: url) { Label("Open in Browser", systemImage: "safari") }
            }
        }
    }
}



/// A navigation link without the disclosure arrow: news apps don't draw one, the whole row is the target.
struct RowLink<Content: View>: View {
    let entry: JournalEntry
    @ViewBuilder let content: Content

    var body: some View {
        ZStack {
            NavigationLink(value: entry) { EmptyView() }.opacity(0)
            content
        }
        .accessibilityElement(children: .combine)   // VoiceOver reads one row as one story: outlet, time, headline
    }
}

/// Feeds and Settings: grouped cards everywhere. On the Mac a plain List is a full-width table, so it is a grouped form
/// at a readable width there.
struct Grouped<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        #if os(macOS)
        Form { content }.formStyle(.grouped).scrollContentBackground(.hidden).frame(maxWidth: 720).frame(maxWidth: .infinity)
        #else
        List { content }
        #endif
    }
}

extension View {
    /// A whole row as a button: iOS lists draw that themselves, the Mac would draw a gray push button.
    @ViewBuilder func rowButton() -> some View {
        #if os(macOS)
        buttonStyle(.plain)
        #else
        tint(.primary)   // the caption stays gray, not the button's color
        #endif
    }
}

/// A capsule search field with a leading magnifier and a clear button, 44 points tall (house Apple rules).
struct SearchField: View {
    @Binding var text: String

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
            TextField("Search stories and outlets", text: $text)
                .textFieldStyle(.plain)
                .autocorrectionDisabled()
                #if os(iOS)
                .submitLabel(.search)
                #endif
            if !text.isEmpty {
                Button { text = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Clear search")
            }
        }
        .padding(.leading, 14).padding(.trailing, text.isEmpty ? 14 : 0)
        .frame(minHeight: 44)
        .background(Color.secondary.opacity(0.12), in: Capsule())   // content layer: a fill, not glass
    }
}

enum Pasteboard {
    static func copy(_ s: String) {
        #if os(iOS)
        UIPasteboard.general.string = s
        #else
        NSPasteboard.general.clearContents(); NSPasteboard.general.setString(s, forType: .string)
        #endif
    }
}

/// The longest headline variant that fits in three lines (two in Compact), so titles end on a word, not "…". Three is
/// as tall as the picture beside it, and two cut headlines until they said nothing ("New report sheds light").
/// The last child is the shortest variant, allowed to truncate.
private struct FittedTitle: View {
    let variants: [String]
    let lines: Int
    #if os(macOS)
    private let line: CGFloat = 17
    #else
    @ScaledMetric(relativeTo: .headline) private var line: CGFloat = 22
    #endif

    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        if size.isAccessibilitySize {   // the largest sizes: the whole headline, as many lines as it takes
            Text(variants.first ?? "").font(.headline).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            ViewThatFits(in: .vertical) {
                ForEach(variants, id: \.self) { Text($0).font(.headline).fixedSize(horizontal: false, vertical: true) }
                Text(variants.last ?? "").font(.headline).lineLimit(lines)
            }
            .frame(maxWidth: .infinity, minHeight: line * CGFloat(lines), maxHeight: line * CGFloat(lines), alignment: .topLeading)
        }
    }
}

/// Every row gets the same square, so the list lines up: the story's image when it has one, otherwise the outlet's
/// initials on a blue tile (Joshua 2026-10-25: a mix of rows with and without thumbnails looked funny).
private struct EntryThumbnail: View {
    let url: URL?
    let page: String
    let source: String
    @State private var preview: URL?
    #if os(macOS)
    private let side: CGFloat = 68   // as tall as the Mac's smaller three lines
    #else
    private let side: CGFloat = 84
    #endif

    var body: some View {
        Group {
            if let url = url ?? preview {
                CachedImage(url: url) { phase in
                    if case .success(let image) = phase { image.resizable().aspectRatio(contentMode: .fill) } else { outlet }
                }
            } else {
                outlet
            }
        }
        .frame(width: side, height: side)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        // no image in the feed: ask the article page for its preview image before settling on initials
        .task(id: page) { if url == nil { preview = await PreviewImage.lookup(page) } }
    }

    /// The outlet's own icon from its site (apple-touch-icon, then favicon), else its initials.
    private var outlet: some View {
        let host = URL(string: page)?.host
        return ZStack {
            Outlet.color(source).opacity(0.12)
            if let host, let touch = URL(string: "https://\(host)/apple-touch-icon.png"), let fav = URL(string: "https://\(host)/favicon.ico") {
                AsyncImage(url: touch) { phase in
                    switch phase {
                    case .success(let image): image.resizable().aspectRatio(contentMode: .fill)
                    case .failure:
                        AsyncImage(url: fav) { p in
                            if case .success(let icon) = p { icon.resizable().interpolation(.high).scaledToFit().frame(width: 36, height: 36) } else { monogram }
                        }
                    default: monogram
                    }
                }
            } else {
                monogram
            }
        }
    }

    private var monogram: some View {
        Text(OutletTile.initials(source)).font(.title2.weight(.bold)).foregroundStyle(Outlet.color(source))
            .accessibilityHidden(true)   // a stand-in picture; the outlet is already read out
    }
}

/// An outlet's mark in Feeds: its initials in its own color, like the web's `.tile`.
struct OutletTile: View {
    let name: String
    @ScaledMetric(relativeTo: .body) private var side = 36.0

    var body: some View {
        Text(Self.initials(name)).font(.footnote.weight(.bold)).minimumScaleFactor(0.6).lineLimit(1)
            .foregroundStyle(Outlet.color(name))
            .frame(width: side, height: side)
            .background(Outlet.color(name).opacity(0.12), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityHidden(true)
    }

    /// "BBC" stays BBC; "Hacker News" is HN; "The Province" is P. Mirrors `initials` in web/read.html.
    static func initials(_ source: String) -> String {
        let trimmed = source.trimmingCharacters(in: .whitespaces)
        if trimmed.count <= 4, trimmed == trimmed.uppercased(), !trimmed.isEmpty { return trimmed }
        let words = trimmed.split(separator: " ").filter { $0.lowercased() != "the" }
        let letters = words.prefix(2).compactMap(\.first).map { String($0).uppercased() }.joined()
        return letters.isEmpty ? "C" : letters
    }
}
