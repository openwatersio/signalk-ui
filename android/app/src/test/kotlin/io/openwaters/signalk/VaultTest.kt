package io.openwaters.signalk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import java.security.ProviderException
import javax.crypto.KeyGenerator

class VaultTest {
    private val tokens = mapOf("http://aurora.local:3000" to "good", "https://boat.example.com" to "other")
    private fun key() = KeyGenerator.getInstance("AES").generateKey()
    private val vault = key().let { key -> Vault { key } }
    private val broken = Vault { throw ProviderException("Keystore operation failed") }

    @Test fun keepsWhatEachAddressGave() {
        val kept = vault.seal(tokens)!!
        assertFalse("aurora" in kept)
        assertEquals(tokens, vault.open(kept))
    }

    @Test fun whatCannotBeReadIsNoSignIn() {
        for (kept in listOf("", "x", "not base64 at all", "AAAA", "AAAA AAAA", vault.seal(tokens)!!.dropLast(8)))
            assertEquals(kept, emptyMap<String, String>(), vault.open(kept))
        assertEquals(emptyMap<String, String>(), key().let { key -> Vault { key } }.open(vault.seal(tokens)!!))
        assertEquals(emptyMap<String, String>(), broken.open(vault.seal(tokens)!!))
    }

    @Test fun whatCannotBeKeptIsLeftOut() = assertNull(broken.seal(tokens))
}
