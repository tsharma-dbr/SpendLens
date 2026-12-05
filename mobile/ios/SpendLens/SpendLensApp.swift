import SwiftUI

@main
struct SpendLensApp: App {
    private let workspace = URL(string: "https://zenitho.org/mobile")!

    var body: some Scene {
        WindowGroup {
            VStack(alignment: .leading, spacing: 18) {
                Text("SpendLens").font(.largeTitle.bold())
                Text("Open your workspace in your browser and sign in to analyze spend and carbon.")
                Link("Open SpendLens", destination: workspace)
                    .buttonStyle(.borderedProminent)
            }
            .padding(28)
        }
    }
}
