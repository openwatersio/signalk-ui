import Foundation
import Security
import SignalKServer

/// Keeps each server's token on this device alone, out of backups. It can be read while the device is locked, since a
/// boat still has something to say then.
struct Keychain: Secrets {
    private func query(_ server: UUID) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "token", kSecAttrAccount: server.uuidString]
    }

    func token(for server: UUID) -> String? {
        var found: CFTypeRef?
        let query = query(server).merging([kSecReturnData: true]) { $1 }
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess else { return nil }
        return (found as? Data).map { String(decoding: $0, as: UTF8.self) }
    }

    func setToken(_ token: String?, for server: UUID) {
        SecItemDelete(query(server) as CFDictionary)
        guard let token else { return }
        let added = query(server).merging([
            kSecValueData: Data(token.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]) { $1 }
        SecItemAdd(added as CFDictionary, nil)
    }
}
