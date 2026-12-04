// swift-tools-version: 5.9
import PackageDescription
import AppleProductTypes

let package = Package(
    name: "SpendLens",
    platforms: [.iOS("16.0")],
    products: [
        .iOSApplication(
            name: "SpendLens",
            targets: ["SpendLens"],
            bundleIdentifier: "org.zenitho.spendlens.offline.playground",
            displayVersion: "1.1.0",
            bundleVersion: "2",
            appIcon: .asset("AppIcon"),
            accentColor: .presetColor(.green),
            supportedDeviceFamilies: [.phone, .pad],
            supportedInterfaceOrientations: [.portrait, .landscapeLeft, .landscapeRight,
                                             .portraitUpsideDown(.when(deviceFamilies: [.pad]))]
        )
    ],
    targets: [
        .executableTarget(name: "SpendLens", path: "App", resources: [
            .copy("index.html"), .process("Assets.xcassets")
        ])
    ]
)
