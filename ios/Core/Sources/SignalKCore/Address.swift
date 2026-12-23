import Foundation

/// Where a server might be, from an address someone typed.
public enum Address: Sendable, Equatable {
    /// What to try, in order.
    case tries([String])
    case invalid
    /// Plain HTTP over the internet, which would show the sign-in to anyone on the way.
    case insecure

    /// Signal K's own ports, with and without a certificate. A server behind a proxy answers at the usual ones.
    private static let (httpPort, httpsPort) = (3000, 3443)

    public init(_ text: String) {
        guard let typed = Typed(text) else {
            self = .invalid
            return
        }
        let isLocal = Self.isLocal(typed.host)
        func url(_ scheme: String, _ port: Int?) -> String {
            let host = typed.host.contains(":") ? "[\(typed.host)]" : typed.host
            let usual = scheme == "http" ? 80 : 443
            return "\(scheme)://\(host)\(port.map { $0 == usual ? "" : ":\($0)" } ?? "")"
        }
        switch (typed.scheme, typed.port) {
        case ("http", _) where !isLocal: self = .insecure
        case (let scheme?, let port): self = .tries([url(scheme, port)])
        case (nil, Self.httpsPort?), (nil, 443?): self = .tries([url("https", typed.port)])
        case (nil, let port?): self = .tries(isLocal ? [url("http", port), url("https", port)] : [url("https", port)])
        case (nil, nil):
            self = .tries(
                isLocal
                    ? [url("http", Self.httpPort), url("http", nil), url("https", Self.httpsPort), url("https", nil)]
                    : [url("https", nil), url("https", Self.httpsPort)])
        }
    }

    /// Whether a host is on the boat's own network, or a private one such as a VPN, and never the internet.
    public static func isLocal(_ host: String) -> Bool {
        if let groups = ipv6(host) {
            return groups == [0, 0, 0, 0, 0, 0, 0, 1] || groups[0] & 0xFFC0 == 0xFE80 || groups[0] & 0xFE00 == 0xFC00
        }
        if let numbers = ipv4(host) {
            return switch (numbers[0], numbers[1]) {
            case (10, _), (127, _), (192, 168), (169, 254): true
            case (172, let second): (16...31).contains(second)
            // Shared by carriers and by VPNs such as Tailscale.
            case (100, let second): (64...127).contains(second)
            default: false
            }
        }
        return !host.contains(".") || ["local", "lan", "home", "internal", "home.arpa"].contains { host.hasSuffix(".\($0)") }
    }

    /// A number that starts with a zero is refused: some systems read it as octal, which can turn a private address into a
    /// public one.
    fileprivate static func ipv4(_ host: String) -> [Int]? {
        let parts = parts(of: host)
        guard parts.count == 4,
            parts.allSatisfy({ (1...3).contains($0.utf8.count) && $0.utf8.allSatisfy((0x30...0x39).contains) && ($0 == "0" || $0.first != "0") })
        else { return nil }
        let numbers = parts.compactMap(Int.init).filter { $0 <= 255 }
        return numbers.count == 4 ? numbers : nil
    }

    /// An IPv6 address's eight groups, or nothing when it isn't one.
    fileprivate static func ipv6(_ host: String) -> [Int]? {
        func groups(_ text: Substring) -> [Int]? {
            if text.isEmpty { return [] }
            let read = text.split(separator: ":", omittingEmptySubsequences: false).map { group in
                (1...4).contains(group.utf8.count) && group.first != "+" && group.first != "-" ? Int(group, radix: 16) : nil
            }
            return read.contains(nil) ? nil : read.compactMap(\.self)
        }
        guard host.contains(":") else { return nil }
        guard let gap = host.firstRange(of: "::") else { return groups(host[...]).flatMap { $0.count == 8 ? $0 : nil } }
        guard let start = groups(host[..<gap.lowerBound]), let end = groups(host[gap.upperBound...]) else { return nil }
        let missing = 8 - start.count - end.count
        return missing < 1 ? nil : start + Array(repeating: 0, count: missing) + end
    }
}

/// The parts of an address that matter. Whatever follows the host, such as a page of the stock UI, is left out.
private struct Typed {
    var scheme: String?
    var host: String
    var port: Int?

    init?(_ text: String) {
        var rest = text.lowercased()[...]
        while rest.first?.isWhitespace == true { rest.removeFirst() }
        while rest.last?.isWhitespace == true { rest.removeLast() }
        if let end = rest.range(of: "://") {
            scheme = String(rest[..<end.lowerBound])
            guard scheme == "http" || scheme == "https" else { return nil }
            rest = rest[end.upperBound...]
        }
        rest = rest.prefix { !"/?#".contains($0) }
        var port: Substring?
        if rest.first == "[" {
            guard let close = rest.firstIndex(of: "]") else { return nil }
            host = String(rest[rest.index(after: rest.startIndex)..<close])
            let after = rest[rest.index(after: close)...]
            if after.first == ":" { port = after.dropFirst() } else if !after.isEmpty { return nil }
            guard host.contains(":") else { return nil }
        } else if rest.filter({ $0 == ":" }).count > 1 {
            host = String(rest)
        } else {
            let colon = rest.firstIndex(of: ":")
            host = String(rest[..<(colon ?? rest.endIndex)])
            port = colon.map { rest[rest.index(after: $0)...] }
        }
        if let port {
            guard port.utf8.allSatisfy((0x30...0x39).contains), let number = Int(port), (1...65535).contains(number) else {
                return nil
            }
            self.port = number
        }
        guard Self.isHost(host) else { return nil }
    }

    private static func isHost(_ host: String) -> Bool {
        if host.contains(":") { return Address.ipv6(host) != nil }
        let labels = parts(of: host)
        // Four numbers that aren't an address can't be a name either.
        if labels.allSatisfy({ $0.utf8.allSatisfy((0x30...0x39).contains) }) { return Address.ipv4(host) != nil }
        return labels.allSatisfy { label in
            !label.isEmpty && !label.hasPrefix("-") && !label.hasSuffix("-")
                && label.unicodeScalars.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" || $0 == "_" }
        }
    }
}
