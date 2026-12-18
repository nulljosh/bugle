import SwiftUI

extension ProPlan {
    static let app = ProPlan(
        name: "Bugle Pro", base: "com.nulljosh.journal.pro", firstVersion: "7.19.0", firstBuild: "202612181530",
        symbol: "eye.slash.fill",
        points: [("Blindspots: the stories only one side covers", "eye.slash"),
                 ("What the left, the right and both sides cover most", "arrow.left.and.right"),
                 ("Your Reading: how what you open leans", "chart.bar.fill")],
        alwaysFree: "Every feed, podcasts, saved stories, topics and sync stay free.",
        privacy: URL(string: "https://bugle.jaybulb.com/privacy")!)
}

/// What Home shows for a Pro collection without Pro.
struct ProCollectionNote: View {
    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: ProPlan.app.symbol).font(.largeTitle).foregroundStyle(.tint).accessibilityHidden(true)
            Text("Blindspots, Popular Left, Popular Right and Both Sides are part of Bugle Pro.")
                .foregroundStyle(.secondary).multilineTextAlignment(.center)
            ProRow().buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
        }
        .frame(maxWidth: .infinity).padding(.top, 48).listRowSeparator(.hidden)
    }
}
