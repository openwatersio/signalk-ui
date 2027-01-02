package io.openwaters.signalk.server

import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import okhttp3.Request
import java.io.IOException
import java.security.cert.X509Certificate
import javax.net.ssl.SSLPeerUnverifiedException

/** What answered when looking for a boat at one or more addresses. */
sealed interface Reached {
    /** @param certificate the one someone trusted for this address, when they did. */
    data class Boat(val url: String, val self: String, val certificate: String? = null) : Reached
    /** A server that made its own certificate. Someone has to say whether to trust it. */
    data class NewCertificate(val url: String, val sha256: String, val name: String) : Reached
    /** The certificate isn't the one trusted at this address before. */
    data class ChangedCertificate(val url: String, val sha256: String, val name: String) : Reached
    data object AnotherBoat : Reached
    data object Nobody : Reached
}

/** How long an address has to answer. */
internal const val ATTEMPT_LIMIT_MS = 5000L

/**
 * Asks every address at once who is there, and takes the earliest in the list that answers. Nothing that could sign
 * someone in is sent.
 *
 * Someone on the network can block https to be asked without it. So where a certificate is remembered, its address is
 * heard first, and one that changed rules out an address without https.
 *
 * @param self the boat to find. Without one, any boat will do.
 * @param isNew whether the boat is one being added. Its own address can be behind a certificate nobody has agreed to
 *   yet while another boat answers at another, so the certificate is asked about first. At a saved boat's address such
 *   a certificate is more likely another boat's, and agreeing to it drops the sign-in there.
 */
suspend fun Clients.reach(
    urls: List<String>, certificates: Map<String, String>, self: String? = null, isNew: Boolean = false,
): Reached = coroutineScope {
    val answers = urls.associateWith { url -> async { identify(url, certificates[url]) } }
    fun isWanted(reached: Reached) = reached is Reached.Boat && (self == null || reached.self == self)
    try {
        val (secure, plain) = urls.partition { it.startsWith("https:") }
        val hasRemembered = secure.any { it in certificates }
        val heard = mutableListOf<Reached>()
        for (url in urls) {
            if (hasRemembered && url in plain) continue
            val reached = answers.getValue(url).await()
            if (isWanted(reached)) return@coroutineScope reached
            heard += reached
        }
        heard.find { it is Reached.ChangedCertificate }?.let { return@coroutineScope it }
        if (hasRemembered) for (url in plain) {
            val reached = answers.getValue(url).await()
            if (isWanted(reached)) return@coroutineScope reached
            heard += reached
        }
        val other = heard.firstOrNull { it != Reached.Nobody && !(isNew && it is Reached.Boat) } ?: heard.firstOrNull { it != Reached.Nobody }
        if (other is Reached.Boat) Reached.AnotherBoat else other ?: Reached.Nobody
    } finally {
        coroutineContext.cancelChildren()
    }
}

/** The boat at one address. A locked server says who it is too, in the first message of its stream. */
internal suspend fun Clients.identify(url: String, certificate: String?): Reached = try {
    val client = ofStranger(url, certificate)
    withTimeoutOrNull(ATTEMPT_LIMIT_MS) {
        val http = Http(client, url)
        if (http.ask("/signalk")["endpoints"] !is JsonObject) return@withTimeoutOrNull null
        http.stream("subscribe=none").use { stream ->
            for (message in stream.messages) message["self"].string?.let { return@use Reached.Boat(url, vesselId(it), certificate) }
            null
        }
    } ?: Reached.Nobody
} catch (error: IOException) {
    val untrusted = untrusted(error)
    when {
        untrusted == null -> if (error is SSLPeerUnverifiedException) misnamed(url, certificate) else Reached.Nobody
        untrusted.isChanged -> Reached.ChangedCertificate(url, untrusted.sha256, untrusted.name)
        else -> Reached.NewCertificate(url, untrusted.sha256, untrusted.name)
    }
}

/** A host with several addresses reports the ones that failed as suppressed, beside the last. */
private fun untrusted(error: Throwable): UntrustedCertificate? =
    error as? UntrustedCertificate ?: (listOfNotNull(error.cause) + error.suppressed).firstNotNullOfOrNull(::untrusted)

/** The certificate is a real one, for some other name, which is common for a public certificate used aboard. */
private suspend fun Clients.misnamed(url: String, certificate: String?): Reached = withContext(Dispatchers.IO) {
    var found: X509Certificate? = null
    val client = ofStranger(url, certificate).newBuilder().hostnameVerifier { _, session ->
        found = session.peerCertificates.first() as X509Certificate
        false
    }.build()
    runCatching { client.newCall(Request.Builder().url(url).build()).execute().close() }
    val other = found ?: return@withContext Reached.Nobody
    if (certificate == null) Reached.NewCertificate(url, other.sha256(), other.subject)
    else Reached.ChangedCertificate(url, other.sha256(), other.subject)
}

/** The server names a boat with "vessels." in front in some places and without it in others. */
fun vesselId(self: String) = self.removePrefix("vessels.")
