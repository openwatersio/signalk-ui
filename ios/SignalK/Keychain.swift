import Foundation
import Security
import SignalKServer

/// Keeps each server's tokens on this device alone, out of backups. They can be read while the device is locked, since a
/// boat still has something to say then.
struct Keychain: Secrets {
    private static let start = "token "

    /// Every token of a server, one for each address.
    private func query(_ server: UUID) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: Self.start + server.uuidString]
    }

    private func query(_ server: UUID, _ address: String) -> [CFString: Any] {
        query(server).merging([kSecAttrAccount: address]) { $1 }
    }

    func token(for server: UUID, at address: String) -> String? {
        var found: CFTypeRef?
        let query = query(server, address).merging([kSecReturnData: true]) { $1 }
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess else { return nil }
        return (found as? Data).map { String(decoding: $0, as: UTF8.self) }
    }

    func setToken(_ token: String?, for server: UUID, at address: String) {
        SecItemDelete(query(server, address) as CFDictionary)
        guard let token else { return }
        let added = query(server, address).merging([
            kSecValueData: Data(token.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]) { $1 }
        SecItemAdd(added as CFDictionary, nil)
    }

    func forget(_ server: UUID) { SecItemDelete(query(server) as CFDictionary) }

    /// Forgets every server but these. The system keeps an app's tokens when the app is deleted.
    func keepOnly(_ servers: [UUID]) {
        var found: CFTypeRef?
        let all: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecMatchLimit: kSecMatchLimitAll, kSecReturnAttributes: true]
        guard SecItemCopyMatching(all as CFDictionary, &found) == errSecSuccess, let items = found as? [[CFString: Any]] else { return }
        let known = Set(servers.map { Self.start + $0.uuidString })
        for service in Set(items.compactMap { $0[kSecAttrService] as? String }) where !known.contains(service) {
            SecItemDelete([kSecClass: kSecClassGenericPassword, kSecAttrService: service] as CFDictionary)
        }
    }
}
