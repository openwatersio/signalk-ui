package io.openwaters.signalk.server

import okhttp3.tls.HeldCertificate
import org.junit.Assert.assertEquals
import org.junit.Test

class TrustTest {
    private fun named(name: String) = HeldCertificate.Builder().commonName(name).organizationalUnit("CN=Other").build().certificate

    @Test fun namesACertificateByItsSubject() {
        for (name in listOf("signalk.local", "Aurora, the \"boat\" + more", "Ærø", "a\\b")) assertEquals(name, named(name).subject)
    }

    @Test fun takesNoNameFromInsideAnother() {
        assertEquals("Wren", nameIn("""OU=Ops\,CN=Fake,CN=Wren"""))
        assertEquals("""x,CN=Aurora""", nameIn("""O=x\,CN=Aurora"""))
        assertEquals("Aurora", nameIn("CN=,O=Aurora"))
        assertEquals("Aurora", nameIn("""CN=\ ,O=Aurora"""))
        assertEquals("C=NO", nameIn("C=NO"))
    }

    @Test fun writesAFingerprintInPairs() = assertEquals("0A FF 10", readable("0aff10"))
}
