#if canImport(Darwin)
import CryptoKit
import Foundation
import Synchronization

/// A certificate nobody vouches for, such as the one a boat's server makes for itself.
public struct Certificate: Sendable, Equatable {
    /// Its SHA-256, as hexadecimal.
    public let fingerprint: String
    /// The name it carries.
    public let name: String

    /// The fingerprint in pairs, as people compare them.
    public var readable: String {
        stride(from: 0, to: fingerprint.count, by: 2).map { fingerprint.dropFirst($0).prefix(2).uppercased() }
            .joined(separator: " ")
    }

    init?(_ trust: SecTrust) {
        guard let leaf = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first else { return nil }
        let digest = SHA256.hash(data: SecCertificateCopyData(leaf) as Data)
        fingerprint = digest.map { String(format: "%02x", $0) }.joined()
        name = SecCertificateCopySubjectSummary(leaf) as String? ?? ""
    }
}

/// Decides which servers to believe: any the system trusts, and one whose certificate someone chose to remember.
public final class Trust: NSObject, URLSessionTaskDelegate, Sendable {
    private let remembered: String?
    private let lastRefused = Mutex<Certificate?>(nil)

    /// - Parameter remembered: The fingerprint of the certificate remembered for the server.
    public init(remembered: String?) { self.remembered = remembered }

    /// The certificate that was turned away, to tell that from a server that can't be reached.
    var refused: Certificate? { lastRefused.withLock { $0 } }

    /// What to do about a server that says who it is. Web views ask the same question.
    public func answer(_ challenge: URLAuthenticationChallenge) -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
            let trust = challenge.protectionSpace.serverTrust
        else { return (.performDefaultHandling, nil) }
        if SecTrustEvaluateWithError(trust, nil) { return (.useCredential, URLCredential(trust: trust)) }
        guard let certificate = Certificate(trust) else { return (.cancelAuthenticationChallenge, nil) }
        if certificate.fingerprint == remembered { return (.useCredential, URLCredential(trust: trust)) }
        lastRefused.withLock { $0 = certificate }
        return (.cancelAuthenticationChallenge, nil)
    }

    public func urlSession(
        _ session: URLSession, didReceive challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) { answer(challenge) }

    /// A redirect could carry the sign-in to another server, so none is followed.
    public func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest
    ) async -> URLRequest? { nil }
}
#endif
