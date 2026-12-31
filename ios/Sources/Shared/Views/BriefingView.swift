import SwiftUI

/// The Briefing: today's five biggest stories, numbered, each with its first line, and how long they take to read. Listen
/// reads it top to bottom. Ground News calls theirs The Last 24, Apple has News Today. Same picks as briefing in
/// web/briefing.js.
struct BriefingView: View {
    let stories: [Story]
    let open: (JournalEntry) -> Void
    @ScaledMetric(relativeTo: .subheadline) private var disc = 28.0
    @StateObject private var listener = Listener()
    @Environment(\.dismiss) private var dismiss

    /// The first sentence of a story's text, or nothing when the feed sent none. A sentence ends at . ! or ? after a
    /// lowercase letter or digit, before a space or the end, so "B.C." and "U.S." do not cut it short.
    static func firstLine(_ e: JournalEntry) -> String {
        var text = e.plainText.hasPrefix("Photograph:") ? "" : e.plainText   // the Guardian sends only a photo credit
        while !e.title.isEmpty, text.hasPrefix(e.title) { text = String(text.dropFirst(e.title.count)).trimmingCharacters(in: .whitespacesAndNewlines) }   // some feeds open with the headline again
        let end = text.firstMatch(of: /[a-z0-9)\u{201D}\u{2019}][.!?](?=\s|$)/).map { $0.range.upperBound } ?? text.endIndex
        let line = String(text[..<end]).trimmingCharacters(in: .whitespaces)
        return line.count > 160 ? String(line.prefix(157)) + "\u{2026}" : line
    }

    /// Minutes to read the five, at least one.
    static func minutes(_ stories: [Story]) -> Int {
        max(1, Int((Double(stories.map { $0.lead.plainText.split(separator: " ").count }.reduce(0, +)) / 230).rounded(.up)))
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(Array(stories.enumerated()), id: \.element.id) { i, s in
                        Button { dismiss(); open(s.lead) } label: {
                            HStack(alignment: .top, spacing: 12) {
                                Text("\(i + 1)").font(.subheadline.weight(.bold)).foregroundStyle(.black.opacity(0.88)).frame(width: disc, height: disc).background(Color.brass, in: Circle())
                                VStack(alignment: .leading, spacing: 4) {
                                    Kicker(entry: s.lead, saved: false, sources: s.publishers)
                                    Text(Headline.clean(s.lead.title, source: s.lead.sourceTitle)).font(.headline)
                                    let line = Self.firstLine(s.lead)
                                    if !line.isEmpty { Text(line).font(.subheadline).foregroundStyle(.secondary).lineLimit(3) }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text("\(stories.count) stories \u{00B7} \(Self.minutes(stories)) min")
                }
            }
            .navigationTitle("Briefing")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.large)
            #endif
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button { listener.toggle(text: script) } label: {
                        Label(listener.speaking ? "Stop" : "Listen", systemImage: listener.speaking ? "stop.fill" : "speaker.wave.2")
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .onDisappear { listener.stop() }
        }
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 560)
        #endif
    }

    /// What Listen reads: each story's number, outlet, headline and first line.
    private var script: String {
        stories.enumerated().map { i, s in
            "\(i + 1). \(s.lead.sourceTitle). \(Headline.clean(s.lead.title, source: s.lead.sourceTitle)). \(Self.firstLine(s.lead))"
        }.joined(separator: "\n")
    }
}

/// The Podcasts list's Summarize button and its sheet: the newest episode of five shows, each in three points. It starts
/// from the show notes; Summarize the Audio works through the episodes themselves, asked for (once, or every day)
/// because it downloads all five. Same picks as Digest in web/briefing.js, which has only the notes.
struct DigestButton: View {
    let episodes: [JournalEntry]
    /// The list is on screen and its shows have loaded, so the sheet may open by itself.
    let ready: Bool
    let open: (JournalEntry) -> Void
    @State private var showing = false
    @AppStorage("digestDaily") private var daily = false
    /// When the sheet last opened, in seconds since 2001.
    @AppStorage("digestShown") private var shown = 0.0

    /// Asked for every day, and not opened yet today. Same rule as due in web/briefing.js.
    static func due(daily: Bool, shown: Double) -> Bool {
        daily && !Calendar.current.isDateInToday(Date(timeIntervalSinceReferenceDate: shown))
    }

    var body: some View {
        Button("Summarize") { showing = true }
            .buttonStyle(Chip())
            .onChange(of: ready, initial: true) { if ready, Self.due(daily: daily, shown: shown) { showing = true } }
            .onChange(of: showing) { if showing { shown = Date.now.timeIntervalSinceReferenceDate } }
            .sheet(isPresented: $showing) { DigestView(episodes: DigestView.picks(episodes), open: open) }
    }
}

struct DigestView: View {
    let episodes: [JournalEntry]
    let open: (JournalEntry) -> Void
    @State private var points: [String: [String]] = [:]
    @State private var failed: Set<String> = []
    /// The reader tapped for the audio; which episodes it worked for (true) or not, and the one being heard now.
    @State private var asked = false
    @State private var heard: [String: Bool] = [:]
    @State private var hearing: String?
    @AppStorage("digestDaily") private var daily = false
    /// The daily summary starts on the audio without a tap, on Wi-Fi only.
    @AppStorage("digestAudio") private var dailyAudio = false
    @Environment(\.dismiss) private var dismiss

    private var audio: Bool { asked || (daily && dailyAudio) }
    /// Nothing for the button to do: already asked, or the daily run is still going or heard them all.
    private var audioDone: Bool { asked || (audio && (hearing != nil || !heard.values.contains(false))) }

    /// The newest episode of each show, five at most; the list comes newest first.
    static func picks(_ episodes: [JournalEntry]) -> [JournalEntry] {
        var shows = Set<String>()
        return Array(episodes.filter { shows.insert($0.sourceTitle).inserted }.prefix(5))
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(episodes) { e in
                        Button { dismiss(); open(e) } label: { row(e) }.buttonStyle(.plain)
                    }
                } footer: {
                    if !audio { Text("From the show notes, not the audio. AI shortens the long ones.") }
                }
                Section {
                    Button("Summarize the Audio") {
                        heard = heard.filter { $0.value }   // try again what the daily run could not fetch
                        asked = true
                    }
                    .disabled(audioDone)
                } footer: {
                    Text("Downloads each episode and listens to it on this device. This can take a few minutes each. Keep this open.")
                }
                Section {
                    Toggle("Summarize every day", isOn: $daily)
                } footer: {
                    Text("Opens this by itself the first time you open Podcasts each day.")
                }
                if daily {
                    Section {
                        Toggle("Use the audio every day", isOn: $dailyAudio)
                    } footer: {
                        Text("Starts on the audio without a tap. Episodes download on Wi-Fi only.")
                    }
                }
            }
            .navigationTitle("In short")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task(id: episodes.map(\.id) + [asked ? "asked" : audio ? "audio" : "notes"]) {   // one at a time, so the first is there to read while the rest are written
                for e in episodes where audio && heard[e.id] == nil {
                    hearing = e.id
                    let answer = await EpisodeAudio.summary(e, wifiOnly: !asked)
                    guard !Task.isCancelled else { return }
                    if let answer { points[e.id] = answer }
                    heard[e.id] = answer != nil
                }
                hearing = nil
                for e in episodes where points[e.id] == nil && Assist.worthIt(e.plainText) {
                    let answer = await Assist.summary(title: Headline.clean(e.title, source: e.sourceTitle), text: e.plainText)
                    guard !Task.isCancelled else { return }
                    if let answer { points[e.id] = answer } else { failed.insert(e.id) }
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 560)
        #endif
    }

    private func row(_ e: JournalEntry) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Kicker(entry: e, saved: false)
            Text(Headline.clean(e.title, source: e.sourceTitle)).font(.headline)
            Group {
                if let lines = points[e.id] {
                    ForEach(lines, id: \.self) { Text($0) }
                } else if !Assist.worthIt(e.plainText) {
                    Text(e.plainText)   // already short: the notes themselves
                } else if failed.contains(e.id) {
                    Text("No summary this time. Try again later.")
                } else {
                    Text("Summarizing…")
                }
            }
            .font(.subheadline).foregroundStyle(.secondary)
            if hearing == e.id {
                Text("Listening to the episode…").font(.caption).foregroundStyle(Color.bugleAccent)
            } else if let worked = heard[e.id] {
                Text(worked ? "Written by AI from the audio." : "The audio did not work this time.").font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
    }
}

#if DEBUG
func briefingDemo() {
    let shows = ["A", "A", "B", "C", "D", "E", "F"].enumerated().map { JournalEntry(title: "t", url: "\($0.offset)", date: .now, htmlContent: "", sourceTitle: $0.element) }
    assert(DigestView.picks(shows).map(\.url) == ["0", "2", "3", "4", "5"], "one episode a show, five at most")
    let now = Date.now.timeIntervalSinceReferenceDate
    assert(DigestButton.due(daily: true, shown: 0) && !DigestButton.due(daily: true, shown: now) && !DigestButton.due(daily: false, shown: 0), "the digest opens by itself once a day, only when asked to")
    let e = JournalEntry(title: "t", url: "u", date: .now, htmlContent: "<p>The vote passed late on Sunday. Both sides claimed a win.</p>")
    assert(BriefingView.firstLine(e) == "The vote passed late on Sunday.", "briefing first line")
    let bc = JournalEntry(title: "t", url: "u", date: .now, htmlContent: "<p>The U.S. and B.C. agreed on Saturday. More soon.</p>")
    assert(BriefingView.firstLine(bc) == "The U.S. and B.C. agreed on Saturday.", "abbreviations do not end a sentence")
    let twice = JournalEntry(title: "A vote", url: "u", date: .now, htmlContent: "<p>A vote</p><p>It passed on Sunday. More soon.</p>")
    assert(BriefingView.firstLine(twice) == "It passed on Sunday.", "a repeated headline is not the first line")
    assert(BriefingView.minutes([Story(lead: e, entries: [e])]) == 1, "briefing minutes")
}
#endif
