import SwiftUI
import os

/// The boot splash: the icon's bugle, already on the launch screen, takes a breath and sounds three waves, then Home
/// opens out of its bell. About a second and a half, while the first feeds load underneath; Reduce Motion gets it still and a fade.
struct Splash: View {
    /// False from launch until the splash has gone (iOS only; true where there is no splash), so the first-run
    /// topic picker never opens over it.
    @MainActor static var finished = true
    static let log = Logger(subsystem: "com.nulljosh.journal", category: "boot")
    /// QA: `-splashAt 0.9` holds the splash at that moment, for a still of any frame of the animation.
    static let frozen = UserDefaults.standard.object(forKey: "splashAt").flatMap { Double("\($0)") }

    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.scenePhase) private var phase
    var done: () -> Void = {}
    /// When the first frame drew. A reference, so setting it from inside the timeline never redraws anything.
    @State private var clock = Clock()
    final class Clock { var start: Date? }

    /// The bell's mouth widening until Home is all there is.
    @State private var opening = false
    private static let box: CGFloat = 300   // the launch picture's size, so boot never jumps

    var body: some View {
        GeometryReader { geo in
            let reach = 2.4 * max(geo.size.width, geo.size.height)
            TimelineView(.animation(paused: still)) { tl in
                // the clock starts at the first frame drawn once the app is active: before that iOS is still crossfading
                // from the launch screen, and a clock started earlier played half the animation behind it
                let first = clock.start ?? (phase == .active ? { clock.start = tl.date; Self.log.info("splash clock start"); return tl.date }() : nil)
                let t = Self.frozen ?? (still ? 0 : first.map { tl.date.timeIntervalSince($0) } ?? 0)
                Horn.call(t, at: 0.1)
                    .frame(width: Self.box, height: Self.box)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background {   // the launch screen's flat blue first, the icon's gradient a moment later
                        ZStack {
                            Color("LaunchBackground")
                            LinearGradient(colors: [Color(light: 0x2FA0FF, dark: 0x06264D), Color(light: 0x0A45C8, dark: 0x010B16)], startPoint: .top, endPoint: .bottom)
                                .opacity(min(1, t / 0.3))
                        }
                    }
            }
            .mask {
                Rectangle().overlay {
                    Circle().frame(width: reach, height: reach)
                        .scaleEffect(opening && !still ? 1 : 0.0001)
                        .position(x: geo.size.width / 2 + Self.box * Horn.mouth.x, y: geo.size.height / 2 + Self.box * Horn.mouth.y)
                        .blendMode(.destinationOut)
                }
                .compositingGroup()
            }
            .opacity(opening && still ? 0 : 1)
        }
        .environment(\.layoutDirection, .leftToRight)   // the drawing never mirrors, so in Arabic and Hebrew the opening must not either
        .ignoresSafeArea()
        .allowsHitTesting(!opening)
        .accessibilityHidden(true)
        .task {   // opens 1.25 s after the first frame, however late that frame came
            if Self.frozen != nil { return }   // a QA still never leaves
            while clock.start == nil { try? await Task.sleep(for: .milliseconds(30)) }
            try? await Task.sleep(for: .seconds(still ? 0.5 : 1.25))
            for _ in 0..<30 where !JournalFeedService.ready { try? await Task.sleep(for: .milliseconds(50)) }   // Home whole, 1.5 s at most
            Self.log.info("splash done, ready \(JournalFeedService.ready)")
            withAnimation(still ? .easeOut(duration: 0.3) : .easeIn(duration: 0.5)) { opening = true }
            try? await Task.sleep(for: .seconds(0.52))
            done()
            Self.finished = true
        }
    }

    /// 0 to 1 and back over `d` seconds from `a`.
    static func pulse(_ t: Double, at a: Double, for d: Double) -> Double { t < a || t > a + d ? 0 : sin((t - a) / d * .pi) }
}
