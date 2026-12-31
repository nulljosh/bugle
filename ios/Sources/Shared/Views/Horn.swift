import SwiftUI

/// The icon's brass bugle, the same shapes as web/horn.svg, drawn on the icon's 1024 grid inside a 1500 box so the
/// sound has room to leave the bell. The launch screen's picture is this at rest, 300 points wide.
struct Horn: View {
    /// 0 to 1: the bell swells.
    var blow = 0.0
    /// 0 to 3: how many waves have left the bell.
    var waves = 0.0
    /// Degrees the tassel swings.
    var swing = 0.0
    /// -1 leans back for the breath, +1 tips up into the call.
    var lean = 0.0
    var sound = Color.white

    /// The bell's mouth, from the middle of the view, as a share of its width.
    static let mouth = CGPoint(x: 0.249, y: -0.072)

    var body: some View {
        Canvas { ctx, size in
            let s = min(size.width, size.height) / 1500
            ctx.translateBy(x: size.width / 2, y: size.height / 2)
            ctx.scaleBy(x: s, y: s)
            for i in 0..<3 {
                let p = (waves - Double(i)) / 3
                guard p > 0, p < 1 else { continue }
                var arc = Path()
                arc.addArc(center: CGPoint(x: 183, y: -47), radius: 320 + 260 * p, startAngle: .degrees(-50), endAngle: .degrees(14), clockwise: false)
                ctx.stroke(arc, with: .color(sound.opacity(min(1, p * 5) * (1 - p))), style: StrokeStyle(lineWidth: 34, lineCap: .round))
            }
            ctx.rotate(by: .degrees(-18 - 5 * lean))
            ctx.translateBy(x: -512, y: -512)
            // the icon sits its drawing at (-10, 60) before the turn
            let shift = CGPoint(x: -10, y: 60).applying(CGAffineTransform(rotationAngle: .pi / 10))
            ctx.translateBy(x: shift.x, y: shift.y)
            let brass = GraphicsContext.Shading.linearGradient(
                Gradient(stops: [.init(color: Color(light: 0xFFF3B0, dark: 0xFFF3B0), location: 0), .init(color: .brass, location: 0.4), .init(color: Self.shade, location: 1)]),
                startPoint: CGPoint(x: 0, y: 300), endPoint: CGPoint(x: 0, y: 760))
            func line(_ path: Path, _ with: GraphicsContext.Shading, _ width: CGFloat) {
                ctx.stroke(path, with: with, style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
            }
            func straight(_ a: CGPoint, _ b: CGPoint) -> Path { Path { $0.move(to: a); $0.addLine(to: b) } }
            line(straight(CGPoint(x: 150, y: 470), CGPoint(x: 700, y: 470)), brass, 86)
            line(Path {
                $0.move(to: CGPoint(x: 330, y: 470))
                $0.addCurve(to: CGPoint(x: 340, y: 700), control1: CGPoint(x: 190, y: 470), control2: CGPoint(x: 190, y: 700))
                $0.addLine(to: CGPoint(x: 590, y: 700))
                $0.addCurve(to: CGPoint(x: 640, y: 480), control1: CGPoint(x: 730, y: 700), control2: CGPoint(x: 730, y: 520))
            }, brass, 86)
            var bell = ctx
            bell.translateBy(x: 560, y: 470); bell.scaleBy(x: 1 + 0.09 * blow, y: 1 + 0.09 * blow); bell.translateBy(x: -560, y: -470)
            bell.fill(Path {
                $0.move(to: CGPoint(x: 560, y: 428))
                $0.addCurve(to: CGPoint(x: 872, y: 200), control1: CGPoint(x: 720, y: 420), control2: CGPoint(x: 800, y: 340))
                $0.addLine(to: CGPoint(x: 920, y: 200)); $0.addLine(to: CGPoint(x: 920, y: 740)); $0.addLine(to: CGPoint(x: 872, y: 740))
                $0.addCurve(to: CGPoint(x: 560, y: 512), control1: CGPoint(x: 800, y: 600), control2: CGPoint(x: 720, y: 520))
            }, with: brass)
            bell.fill(Path(ellipseIn: CGRect(x: 828, y: 180, width: 184, height: 580)), with: brass)
            bell.fill(Path(ellipseIn: CGRect(x: 872, y: 234, width: 112, height: 472)), with: .color(Color(light: 0x6B3A00, dark: 0x6B3A00)))
            ctx.fill(Path(roundedRect: CGRect(x: 60, y: 412, width: 70, height: 116), cornerRadius: 30), with: brass)
            ctx.fill(Path(roundedRect: CGRect(x: 100, y: 434, width: 80, height: 72), cornerRadius: 20), with: .color(Self.shade))
            line(straight(CGPoint(x: 190, y: 446), CGPoint(x: 640, y: 446)), .color(.white.opacity(0.75)), 18)
            line(straight(CGPoint(x: 360, y: 668), CGPoint(x: 560, y: 668)), .color(.white.opacity(0.5)), 14)
            ctx.translateBy(x: 435, y: 700); ctx.rotate(by: .degrees(swing)); ctx.translateBy(x: -435, y: -700)
            line(Path {
                $0.move(to: CGPoint(x: 420, y: 700))
                $0.addCurve(to: CGPoint(x: 450, y: 930), control1: CGPoint(x: 380, y: 800), control2: CGPoint(x: 470, y: 830))
                $0.move(to: CGPoint(x: 450, y: 700))
                $0.addCurve(to: CGPoint(x: 540, y: 910), control1: CGPoint(x: 500, y: 790), control2: CGPoint(x: 420, y: 840))
            }, .color(.coral), 30)
            ctx.fill(Path(ellipseIn: CGRect(x: 416, y: 906, width: 68, height: 68)), with: .color(.coral))
            ctx.fill(Path(ellipseIn: CGRect(x: 520, y: 888, width: 56, height: 56)), with: .color(.coral))
        }
        .accessibilityHidden(true)
    }

    private static let shade = Color(light: 0xC77A00, dark: 0xC77A00)

    /// One call that starts at `at`: the breath, the bell, three waves and the tassel settling.
    static func call(_ t: Double, at: Double = 0, sound: Color = .white) -> Horn {
        let u = t - at
        return Horn(blow: Splash.pulse(u, at: 0.3, for: 0.5), waves: max(0, (u - 0.35) / 0.16),
                    swing: u > 0.15 ? 16 * sin((u - 0.15) * 7) * exp(-(u - 0.15) * 2.2) : 0,
                    lean: Splash.pulse(u, at: 0.25, for: 0.6) - 0.8 * Splash.pulse(u, at: 0, for: 0.3), sound: sound)
    }
}

/// The bugle on waiting and empty screens: it sounds every 1.8 s while `tooting` (loading), and rests otherwise.
struct HornLoop: View {
    var tooting = true
    var size: CGFloat = 160
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        TimelineView(.animation(paused: still || !tooting)) { tl in
            Horn.call(tooting && !still ? tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.8) : 0, sound: .bugleAccent)
                .frame(width: size, height: size)
        }
    }
}

/// Home's way into the Briefing: the icon's blue with its bugle on it. Same as `.brief-card` in web/home.css.
struct BriefingCard: View {
    let stories: [Story]
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Briefing").font(.title2.weight(.bold))
                Text("\(stories.count) stories \u{00B7} \(BriefingView.minutes(stories)) min").font(.subheadline)
            }
            .foregroundStyle(.white)
            .padding(.vertical, 16).padding(.leading, 24).padding(.trailing, 132)
            .frame(maxWidth: .infinity, minHeight: 96, alignment: .leading)
            .background(alignment: .trailing) { Horn().frame(width: 190, height: 190).offset(x: 18) }
            .background(LinearGradient(colors: [Color(light: 0x1674E8, dark: 0x1674E8), Color(light: 0x0A45C8, dark: 0x0A45C8)], startPoint: .top, endPoint: .bottom))
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }
}
