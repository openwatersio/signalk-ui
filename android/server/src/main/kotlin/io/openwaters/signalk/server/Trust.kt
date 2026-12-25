package io.openwaters.signalk.server

import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.net.Socket
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.security.auth.x500.X500Principal

/** A certificate that nobody the device trusts vouches for. */
class UntrustedCertificate(
    val sha256: String,
    val name: String,
    /** Another one was trusted at this address before. */
    val isChanged: Boolean,
) : CertificateException("The certificate isn't trusted.")

fun X509Certificate.sha256(): String =
    MessageDigest.getInstance("SHA-256").digest(encoded).joinToString("") { "%02x".format(it) }

/** A fingerprint in pairs, as people compare them. */
fun readable(sha256: String) = sha256.chunked(2).joinToString(" ").uppercase()

/** Who it says it is for. A server that made its own can put anything here. */
val X509Certificate.subject get() = nameIn(subjectX500Principal.getName(X500Principal.RFC2253))

/** The common name in one written as RFC 2253 has it, or the organization. A comma inside a value has a backslash before it. */
internal fun nameIn(subject: String): String {
    val parts = Regex("([^=,+]+)=((?:\\\\.|[^,+\\\\])*)").findAll(subject)
        .map { it.groupValues[1] to it.groupValues[2].replace(Regex("\\\\(.)"), "$1") }.filter { it.second.isNotBlank() }.toList()
    return listOf("CN", "O").firstNotNullOfOrNull { key -> parts.find { it.first == key }?.second } ?: subject
}

/** Makes the client for each server. All of them share one pool of connections. */
class Clients(private val base: OkHttpClient = usualClient) {
    private val noPool = ConnectionPool(0, 1, TimeUnit.SECONDS)
    private val made = ConcurrentHashMap<Pair<String, String?>, OkHttpClient>()

    /** @param remembered the certificate someone trusted for this address. */
    fun of(url: String, remembered: String?): OkHttpClient = made.getOrPut(url to remembered) {
        // The API never redirects, and following one could carry a sign-in to another server. So could trying again: by
        // then another boat can be at the address, and only a new attempt checks who is there.
        val builder = base.newBuilder().followRedirects(false).retryOnConnectionFailure(false)
        if (url.startsWith("https:")) {
            val trust = RememberingTrust(remembered, base.hostnameVerifier)
            val context = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
            builder.sslSocketFactory(context.socketFactory, trust).hostnameVerifier(trust.names)
        }
        builder.build()
    }

    /**
     * For asking who is at an address. It keeps no connection, so none that leads to another boat is around for the
     * sign-in to go out on.
     */
    fun ofStranger(url: String, remembered: String?): OkHttpClient = of(url, remembered).newBuilder().connectionPool(noPool).build()

    /** Ends every request, and closes what is kept for the next one. */
    fun drop() {
        base.dispatcher.cancelAll()
        base.connectionPool.evictAll()
    }
}

/** Notices within seconds when a boat is gone, since a connection over Wi-Fi can die without a word. */
private val usualClient
    get() = OkHttpClient.Builder().connectTimeout(Duration.ofSeconds(5)).readTimeout(Duration.ofSeconds(15))
        .pingInterval(Duration.ofSeconds(10))
        // Signal K closes a connection that has been idle for 5 seconds. Using one just then fails, and nothing tries again.
        .connectionPool(ConnectionPool(5, 3, TimeUnit.SECONDS)).build()

/** Trusts what the device does, and otherwise only the certificate someone agreed to. */
private class RememberingTrust(private val remembered: String?, usual: HostnameVerifier) : X509ExtendedTrustManager() {
    private val system = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        .apply { init(null as KeyStore?) }.trustManagers.filterIsInstance<X509ExtendedTrustManager>().first()

    /** A server's own certificate seldom has the address it's reached at, so being the remembered one is enough. */
    val names = HostnameVerifier { host, session ->
        val certificate = session.peerCertificates.first() as X509Certificate
        certificate.sha256() == remembered || usual.verify(host, session)
    }

    private fun check(chain: Array<X509Certificate>, bySystem: () -> Unit) {
        val sha256 = chain.first().sha256()
        if (sha256 == remembered) return
        try {
            bySystem()
        } catch (_: CertificateException) {
            throw UntrustedCertificate(sha256, chain.first().subject, isChanged = remembered != null)
        }
    }

    override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) =
        check(chain) { system.checkServerTrusted(chain, authType) }
    override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket) =
        check(chain) { system.checkServerTrusted(chain, authType, socket) }
    override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine) =
        check(chain) { system.checkServerTrusted(chain, authType, engine) }

    override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = throw CertificateException()
    override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket) = throw CertificateException()
    override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine) = throw CertificateException()
    override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers
}
