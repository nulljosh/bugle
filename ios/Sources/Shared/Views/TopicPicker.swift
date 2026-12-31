import SwiftUI

/// First run: pick a few topics to follow, like Yahoo News and SmartNews. Each becomes a chip on Home that shows only
/// stories with that word. Words that turn up in headlines, not sections. Same list as web/picker.js.
struct TopicPicker: View {
    @Binding var topics: String
    let done: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still
    /// Fewer columns as the text grows, so no topic is cut.
    @ScaledMetric(relativeTo: .subheadline) private var column = 104.0
    /// When the last chip was picked: the bugle sounds for it.
    @State private var tooted = Date.distantPast
    static let words = ["AI", "Climate", "Economy", "Election", "Housing", "Markets", "Oil", "Space", "Health",
                        "Canada", "Vancouver", "China", "Ukraine", "Apple", "Tesla", "Crypto"]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // the bugle sounds for every pick
                    TimelineView(.animation(paused: still)) { tl in
                        Horn.call(still ? 0 : tl.date.timeIntervalSince(tooted), sound: .bugleAccent).frame(width: 150, height: 150)
                    }
                    .frame(maxWidth: .infinity)
                    Text("Pick a few. Each one becomes a chip on Home, and you can change them any time.")
                        .foregroundStyle(.secondary).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: column), spacing: 8)], spacing: 4) {
                        ForEach(Self.words, id: \.self) { w in
                            let on = Topics.has(w, in: topics)
                            Button(w) { topics = Topics.toggled(w, in: topics); tooted = .now }
                                .buttonStyle(Chip(on: on, wide: true))
                                .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
                .padding(20)
            }
            .navigationTitle("What do you follow?")
            .safeAreaInset(edge: .bottom) {
                Button { done() } label: { Text("Continue").frame(maxWidth: .infinity, minHeight: 48) }
                    .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(.bugleFill)
                    .padding(.horizontal, 20).padding(.bottom, 8)
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Not now") { done() } } }
        }
    }
}
