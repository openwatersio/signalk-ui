package io.openwaters.signalk

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.edit
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keeps the servers on this device, with each one's sign-in encrypted by a key that never leaves it. */
class DeviceStore(context: Context) : ServerStore {
    private val servers = context.getSharedPreferences("servers", Context.MODE_PRIVATE)
    private val tokens = context.getSharedPreferences("tokens", Context.MODE_PRIVATE)

    /** The tokens in [tokens], so one that hasn't changed isn't at risk from a phone that can't encrypt just then. */
    private var kept = emptyMap<String, Map<String, String>>()

    /** Saved servers this version can't read. They can come from a newer one, so they are kept for it. */
    private var unread = emptyList<JsonElement>()

    override fun load(): List<SavedServer>? = try {
        val text = servers.getString("all", null) ?: return null
        val saved = Json.parseToJsonElement(text).array.map { json ->
            json to SavedServer.from(json, json["id"].string?.let { tokens.getString(it, null) }?.let(vault::open).orEmpty())
        }
        unread = saved.filter { it.second == null }.map { it.first }
        saved.mapNotNull { it.second }.also { kept = tokensOf(it) }
    } catch (_: SerializationException) {
        emptyList()
    }

    override fun save(servers: List<SavedServer>) {
        this.servers.edit { putString("all", JsonArray(servers.map { it.json } + unread).toString()) }
        val new = tokensOf(servers)
        val changed = new.filter { (id, those) -> kept[id] != those }.mapValues { vault.seal(it.value) }
        tokens.edit {
            for (id in tokens.all.keys - new.keys - unread.mapNotNull { it["id"].string }.toSet()) remove(id)
            // Without a new one the old goes too, since it can hold a token that isn't trusted any more.
            for ((id, sealed) in changed) if (sealed == null) remove(id) else putString(id, sealed)
        }
        // One that couldn't be encrypted is tried again the next time.
        kept = new - changed.filterValues { it == null }.keys
    }

    private fun tokensOf(servers: List<SavedServer>) =
        servers.filter { it.signIns.isNotEmpty() }.associate { server -> server.id to server.signIns.mapValues { it.value.token } }

    override var openId: String?
        get() = servers.getString("open", null)
        set(value) = servers.edit { putString("open", value) }

    private val vault = Vault {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        store.getKey(ALIAS, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).apply {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
            )
        }.generateKey()
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "sign-ins"
    }
}

/**
 * Turns one boat's tokens, by address, into text only this device can read.
 *
 * What it can't read or write counts as no sign-in, and then the boat asks to sign in again. Phones fail at this in many
 * ways, with exceptions of their own, and none of them is worth losing every boat for.
 */
class Vault(private val key: () -> SecretKey) {
    fun seal(tokens: Map<String, String>): String? = runCatching {
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.doFinal(JsonObject(tokens.mapValues { JsonPrimitive(it.value) }).toString().toByteArray())
        listOf(cipher.iv, sealed).joinToString(" ") { Base64.getEncoder().encodeToString(it) }
    }.getOrNull()

    fun open(kept: String): Map<String, String> = runCatching {
        val (iv, sealed) = kept.split(' ').map { Base64.getDecoder().decode(it) }
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv)) }
        Json.parseToJsonElement(String(cipher.doFinal(sealed))).fields.mapNotNull { (url, token) -> token.string?.let { url to it } }.toMap()
    }.getOrDefault(emptyMap())

    private companion object {
        const val CIPHER = "AES/GCM/NoPadding"
    }
}
