// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "SignalKCore",
    platforms: [.iOS(.v26), .macOS(.v15)],
    products: [.library(name: "SignalKCore", targets: ["SignalKCore"])],
    targets: [
        .target(name: "SignalKCore"),
        .testTarget(name: "SignalKCoreTests", dependencies: ["SignalKCore"])
    ]
)
