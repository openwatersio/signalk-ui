package io.openwaters.signalk

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import androidx.core.content.edit
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keeps the servers on this device, with each one's sign-in encrypted by a key that never leaves it. */
class DeviceStore(context: Context) : ServerStore {
    private val servers = context.getSharedPreferences("servers", Context.MODE_PRIVATE)
    private val tokens = context.getSharedPreferences("tokens", Context.MODE_PRIVATE)

    override fun load(): List<SavedServer> = try {
        Json.parseToJsonElement(servers.getString("all", "[]")!!).array.mapNotNull { json ->
            SavedServer.from(json, json["id"].string?.let { tokens.getString(it, null) }?.let(::decrypt))
        }
    } catch (_: SerializationException) {
        emptyList()
    }

    override fun save(servers: List<SavedServer>) {
        this.servers.edit { putString("all", JsonArray(servers.map { it.json }).toString()) }
        tokens.edit {
            clear()
            for (server in servers) server.token?.let { putString(server.id, encrypt(it)) }
        }
    }

    override var openId: String?
        get() = servers.getString("open", null)
        set(value) = servers.edit { putString("open", value) }

    private val key: SecretKey
        get() {
            val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
            return store.getKey(ALIAS, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).apply {
                init(
                    KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
                )
            }.generateKey()
        }

    private fun encrypt(token: String): String {
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key) }
        return listOf(cipher.iv, cipher.doFinal(token.toByteArray())).joinToString(" ") { Base64.encodeToString(it, Base64.NO_WRAP) }
    }

    /** Nothing comes back when the key is gone, and then the boat asks to sign in again. */
    private fun decrypt(kept: String): String? = try {
        val (iv, sealed) = kept.split(' ').map { Base64.decode(it, Base64.NO_WRAP) }
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv)) }
        String(cipher.doFinal(sealed))
    } catch (error: GeneralSecurityException) {
        Log.w("Servers", "Couldn't read a saved sign-in", error)
        null
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "sign-ins"
        const val CIPHER = "AES/GCM/NoPadding"
    }
}
