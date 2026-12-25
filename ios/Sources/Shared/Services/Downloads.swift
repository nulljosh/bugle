import AVFoundation
import CryptoKit
import Foundation
import NaturalLanguage
import Speech

/// Podcasts offline: an episode's audio saved on the device, so it plays on a plane. The player prefers the saved file,
/// and an episode played to the end is removed, Apple Podcasts' default. Not backed up; it can always download again.
/// ponytail: a plain foreground download with a spinner, no background session; add one if long episodes on slow
/// networks need to finish with the app closed. The web streams only: a browser cannot slice a cross-site file for
/// the range requests audio makes.
@MainActor
final class Downloads: ObservableObject {
    static let shared = Downloads()
    /// Episodes downloading now, by id.
    @Published private(set) var busy: Set<String> = []

    private let dir: URL = {
        var d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("episodes", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true
        try? d.setResourceValues(v)
        return d
    }()

    /// The saved file, when there is one.
    func file(_ e: JournalEntry) -> URL? {
        guard e.audioURL != nil else { return nil }
        let f = path(e)
        return FileManager.default.fileExists(atPath: f.path) ? f : nil
    }

    func toggle(_ e: JournalEntry) {
        if file(e) != nil { remove(e) } else { Task { await download(e) } }
    }

    func download(_ e: JournalEntry) async {
        guard let url = e.audioURL, !busy.contains(e.id), file(e) == nil else { return }
        busy.insert(e.id)
        defer { busy.remove(e.id) }
        guard let (tmp, response) = try? await URLSession.shared.download(from: url),
              ((response as? HTTPURLResponse)?.statusCode ?? 200) < 400 else { return }
        try? FileManager.default.moveItem(at: tmp, to: path(e))
    }

    func remove(_ e: JournalEntry) {
        try? FileManager.default.removeItem(at: path(e))
        objectWillChange.send()
    }

    /// One file per episode, named by a hash of its id (its link or audio URL), keeping the audio's extension so the
    /// player knows the format.
    private func path(_ e: JournalEntry) -> URL {
        let name = SHA256.hash(data: Data(e.id.utf8)).map { String(format: "%02x", $0) }.joined().prefix(32)
        let ext = ["mp3", "m4a", "aac", "mp4", "wav"].contains(e.audioURL?.pathExtension.lowercased() ?? "") ? e.audioURL!.pathExtension.lowercased() : "mp3"
        return dir.appendingPathComponent(String(name)).appendingPathExtension(ext)
    }

    /// The words spoken in an episode: from the saved file, or from a copy fetched for this and removed after.
    /// `wifiOnly`: nobody tapped for this one, so it must not use up mobile data.
    fileprivate func words(_ e: JournalEntry, wifiOnly: Bool) async -> String? {
        let hint = e.title + " " + e.plainText
        if let saved = file(e) { return await EpisodeAudio.transcribe(saved, hint: hint) }
        guard let url = e.audioURL else { return nil }
        var request = URLRequest(url: url)
        request.allowsExpensiveNetworkAccess = !wifiOnly
        guard let (tmp, response) = try? await URLSession.shared.download(for: request),
              ((response as? HTTPURLResponse)?.statusCode ?? 200) < 400 else { return nil }
        let copy = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(path(e).pathExtension)
        guard (try? FileManager.default.moveItem(at: tmp, to: copy)) != nil else { return nil }
        defer { try? FileManager.default.removeItem(at: copy) }
        return await EpisodeAudio.transcribe(copy, hint: hint)
    }
}

/// An episode in three points from what is said in it, not its show notes. Apple's speech model writes the words down
/// and Assist shortens them, both on the device. The web cannot: a browser may not read another site's audio file.
@MainActor
enum EpisodeAudio {
    /// Answers since launch, by episode, so an hour of audio is not worked through twice.
    private static var kept: [String: [String]] = [:]

    /// Nil when the audio could not be fetched, heard or shortened; the caller falls back to the show notes.
    static func summary(_ e: JournalEntry, wifiOnly: Bool = false) async -> [String]? {
        if let known = kept[e.id] { return known }
        guard Assist.ready, var text = await Downloads.shared.words(e, wifiOnly: wifiOnly),Assist.worthIt(text) else { return nil }
        let title = Headline.clean(e.title, source: e.sourceTitle)
        // An hour of talk is far more than the model holds: shorten each part, then the parts' points together.
        while text.count > partSize {
            let all = parts(text)
            var lines: [String] = [], done = 0
            for part in all {
                guard !Task.isCancelled else { return nil }
                if let answer = await Assist.summary(title: title, text: part, episode: true) { lines += answer; done += 1 }
            }
            let shorter = lines.joined(separator: "\n")
            guard done * 2 > all.count, shorter.count < text.count else { return nil }   // too much missing to call it the episode
            text = shorter
        }
        guard !Task.isCancelled, let answer = await Assist.summary(title: title, text: text, episode: true) else { return nil }
        kept[e.id] = answer
        return answer
    }

    /// What Assist.summary reads at once.
    static let partSize = 7000

    static func parts(_ text: String) -> [String] {
        let all = Array(text)
        return stride(from: 0, to: all.count, by: partSize).map { String(all[$0..<min($0 + partSize, all.count)]) }
    }

    /// The file's speech as text. The hint (title and show notes) says which language to listen for.
    nonisolated static func transcribe(_ file: URL, hint: String) async -> String? {
        #if canImport(FoundationModels)   // the same SDK brought both models
        if #available(iOS 26.0, macOS 26.0, *), SpeechTranscriber.isAvailable {
            let here = Locale.current, code = NLLanguageRecognizer.dominantLanguage(for: hint)?.rawValue
            let want = code == nil || code == here.language.languageCode?.identifier ? here : Locale(identifier: code!)
            var found = await SpeechTranscriber.supportedLocale(equivalentTo: want)
            if found == nil { found = await SpeechTranscriber.supportedLocales.first { $0.language.languageCode == want.language.languageCode } }
            guard let locale = found else { return nil }
            let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [])
            let analyzer = SpeechAnalyzer(modules: [transcriber])
            async let text = transcriber.results.reduce(into: "") { $0 += String($1.text.characters) }
            do {
                // the language's speech model, fetched from Apple once
                if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) { try await request.downloadAndInstall() }
                if let end = try await analyzer.analyzeSequence(from: AVAudioFile(forReading: file)) {
                    try await analyzer.finalizeAndFinish(through: end)
                } else {
                    await analyzer.cancelAndFinishNow()
                }
                return try await text
            } catch {
                await analyzer.cancelAndFinishNow()
            }
        }
        #endif
        return nil
    }
}

#if DEBUG
@MainActor func episodeAudioDemo() {
    let long = String(repeating: "word ", count: 3000)
    assert(EpisodeAudio.parts(long).count == 3 && EpisodeAudio.parts(long).joined() == long, "a long transcript in parts, nothing dropped")
}
#endif
