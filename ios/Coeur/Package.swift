// swift-tools-version: 5.10
import PackageDescription

// CryptoKit fait partie d'iOS et de macOS. Sous Linux (tests), swift-crypto offre la même interface.
#if os(Linux)
let paquets: [Package.Dependency] = [.package(url: "https://github.com/apple/swift-crypto.git", from: "3.0.0")]
let dependances: [Target.Dependency] = [.product(name: "Crypto", package: "swift-crypto")]
#else
let paquets: [Package.Dependency] = []
let dependances: [Target.Dependency] = []
#endif

let package = Package(
    name: "Coeur",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "Coeur", targets: ["Coeur"])],
    dependencies: paquets,
    targets: [
        .target(name: "Coeur", dependencies: dependances),
        .testTarget(name: "CoeurTests", dependencies: ["Coeur"]),
    ]
)
