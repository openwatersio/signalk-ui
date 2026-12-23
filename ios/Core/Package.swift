// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "SignalKCore",
    platforms: [.iOS("26.1"), .macOS(.v26)],
    products: [
        .library(name: "SignalKCore", targets: ["SignalKCore"]),
        .library(name: "SignalKServer", targets: ["SignalKServer"])
    ],
    targets: [
        .target(name: "SignalKCore"),
        // The only code that talks to Signal K. It needs Apple's networking, so on Linux only what is saved is left.
        .target(name: "SignalKServer", dependencies: ["SignalKCore"]),
        .testTarget(name: "SignalKCoreTests", dependencies: ["SignalKCore"]),
        .testTarget(name: "SignalKServerTests", dependencies: ["SignalKServer"])
    ]
)
