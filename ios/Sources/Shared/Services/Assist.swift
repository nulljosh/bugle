import Foundation
import SwiftUI
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Two helpers from Apple Intelligence, on the device, each off until asked for: a story in three points, and leaving
/// out the stories a reader described in their own words. Nothing is sent anywhere. The web reader does the same
/// through functions/ai.js. Without Apple Intelligence neither shows.
enum Assist {
    static var ready: Bool {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *) { return SystemLanguageModel.default.isAvailable }
        #endif
        return false
    }

    /// Long enough to be worth three points: a blurb is already short. Same rule as mountSummary in web/assist.js.
    static func worthIt(_ text: String) -> Bool { text.split(whereSeparator: \.isWhitespace).count >= 120 }

    /// `episode`: the text is what was said in a podcast (EpisodeAudio in Downloads.swift), not a written story.
    static func summary(title: String, text: String, episode: Bool = false) async -> [String]? {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *) {
            let what = episode ? "podcast episode, from what was said in it, leaving out the adverts," : "news story"
            let session = LanguageModelSession(instructions: """
            You summarize one \(what) for a reader in a hurry. Write exactly three short sentences, each on its own line, in the language the story is written in. \
            Use only what the story says. Keep its names, numbers and doubts exactly: if the story says "may" or "police say", so do you. \
            Add no opinion, no background and no advice. Plain text only: no heading, no bullets, no numbering.
            """)
            // ponytail: the first 7,000 characters; the device's model holds about 4,000 tokens in all
            guard let answer = try? await session.respond(to: "Headline: \(title)\n\nStory:\n\(text.prefix(7000))") else { return nil }
            return points(answer.content)
        }
        #endif
        return nil
    }

    /// Which of these headlines are about what the reader would rather not read, as indexes; nil when the model gave no answer.
    static func sift(_ rule: String, _ titles: [String]) async -> Set<Int>? {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *) {
            let session = LanguageModelSession(instructions: """
            A reader told us what they would rather not read. You get their words and a numbered list of headlines. \
            Judge each headline on its own. Use what you know: a player, coach, team or league means sports even when the word is missing. \
            A headline about something else that only mentions the subject in passing does not count. \
            Reply with the numbers of the headlines that match, separated by commas, and nothing else. If none match, reply NONE.
            """)
            let list = titles.enumerated().map { "\($0.offset + 1). \($0.element.prefix(160))" }.joined(separator: "\n")
            guard let answer = try? await session.respond(to: "They would rather not read: \(rule)\n\n\(list)") else { return nil }
            return picks(answer.content, count: titles.count)
        }
        #endif
        return nil
    }

    /// The model's lines without bullets or numbers; nil when there is nothing usable. Same rule as points in functions/ai.js.
    static func points(_ text: String) -> [String]? {
        let lines = text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces).replacing(/^(?:[-*\u{2022}]|\d+[.)])\s+/, with: "") }.filter { !$0.isEmpty }
        return lines.count >= 2 && lines.allSatisfy { $0.count <= 400 } ? Array(lines.prefix(4)) : nil
    }

    /// The numbers in the answer as indexes; anything that is not a plain list of numbers means none.
    static func picks(_ text: String, count: Int) -> Set<Int> {
        guard text.allSatisfy({ $0.isNumber || $0.isWhitespace || $0 == "," || $0 == "." }) else { return [] }
        return Set(text.split { !$0.isNumber }.compactMap { Int($0) }.map { $0 - 1 }.filter { (0..<count).contains($0) })
    }
}

/// Headlines the reader asked to leave out. Each is asked about once per wording and remembered while it is in the feeds.
@MainActor
final class Sift: ObservableObject {
    static let shared = Sift()
    private static let key = "sift", batch = 25, most = 200
    private struct Kept: Codable { var rule = ""; var seen: [String: Bool] = [:] }
    private var kept: Kept
    private var task: Task<Void, Never>?
    /// The headlines of the last refresh, so new wording is asked about at once.
    private var titles: [String] = []
    /// Titles to hide; JournalFeedService drops them before grouping.
    @Published private(set) var hidden: Set<String> = []

    private init() {
        kept = UserDefaults.standard.data(forKey: Self.key).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) } ?? Kept()
        hidden = Assist.ready ? Set(kept.seen.filter(\.value).keys) : []
    }

    var rule: String { kept.rule }

    func set(_ text: String) {
        let rule = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        guard rule != kept.rule else { return }
        kept = Kept(rule: rule)
        save()
        run(titles)
    }

    /// Ask about the headlines not seen yet, newest first. No answer leaves a story in, and the next refresh asks again.
    func run(_ titles: [String]) {
        self.titles = titles
        task?.cancel()
        guard Assist.ready, !kept.rule.isEmpty, !titles.isEmpty else { return }
        let live = Set(titles), rule = kept.rule
        kept.seen = kept.seen.filter { live.contains($0.key) }
        var fresh: [String] = [], added = Set<String>()
        for t in titles where kept.seen[t] == nil && added.insert(t).inserted && fresh.count < Self.most { fresh.append(t) }
        task = Task {
            for start in stride(from: 0, to: fresh.count, by: Self.batch) {
                let part = Array(fresh[start..<min(start + Self.batch, fresh.count)])
                guard let out = await Assist.sift(rule, part), !Task.isCancelled, rule == kept.rule else { return }
                for (i, t) in part.enumerated() { kept.seen[t] = out.contains(i) }
                save()
            }
        }
    }

    private func save() {
        hidden = Set(kept.seen.filter(\.value).keys)
        if let d = try? JSONEncoder().encode(kept) { UserDefaults.standard.set(d, forKey: Self.key) }
    }
}

/// Settings: what to leave out, in the reader's own words. Only where Apple Intelligence is on.
struct LeftOutSection: View {
    @ObservedObject private var sift = Sift.shared
    @State private var text = Sift.shared.rule

    var body: some View {
        Section {
            TextField("celebrity gossip, sports scores", text: $text)
                .onSubmit { sift.set(text) }
                .onDisappear { sift.set(text) }
        } header: {
            Text("Left out")
        } footer: {
            if sift.rule.isEmpty {
                Text("Say what you would rather not read. AI checks each new headline and leaves those stories out.")
            } else if sift.hidden.isEmpty {
                Text("Nothing left out yet.")
            } else {
                Text("\(sift.hidden.count) stories left out")
            }
        }
    }
}

/// The story in three points.
struct SummaryView: View {
    let title: String
    let text: String
    /// An episode's points from its audio, tried before the text (its show notes).
    var audio: (() async -> [String]?)? = nil
    @State private var points: [String]?
    @State private var failed = false
    /// Working from the audio, or the points came from it.
    @State private var hearing = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if let points {
                        ForEach(points, id: \.self) { Text($0).textSelection(.enabled) }
                    } else if failed {
                        Text("No summary this time. Try again later.").foregroundStyle(.secondary)
                    } else {
                        HStack(spacing: 12) { ProgressView(); Text("Summarizing…").foregroundStyle(.secondary) }
                    }
                } header: {
                    Text(title)
                } footer: {
                    if hearing {
                        Text(points == nil ? "Listening to the whole episode. This can take a few minutes." : "Written by AI from the episode's audio. Check the episode itself.")
                    } else if points != nil {
                        Text("Written by AI from this story. Check the story itself.")
                    }
                }
            }
            .navigationTitle("In short")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task {
                if let audio {
                    hearing = true
                    points = await audio()
                    guard !Task.isCancelled else { return }
                    hearing = points != nil
                }
                if points == nil, Assist.worthIt(text) { points = await Assist.summary(title: title, text: text) }
                failed = points == nil
            }
        }
        .presentationDetents([.medium, .large])
        #if os(macOS)
        .frame(minWidth: 440, minHeight: 320)
        #endif
    }
}
