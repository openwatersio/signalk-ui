package io.openwaters.signalk.server

import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.serialization.json.Json
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import javax.net.ServerSocketFactory

/** Answers as signalk-server does with security on, for one boat. */
class FakeBoat(self: String, certificate: HeldCertificate? = null, port: Int = 0, private val isLocked: Boolean = true) : AutoCloseable {
    private val self = "vessels.$self"
    private val server = MockWebServer()
    val url get() = server.url("/").toString().removeSuffix("/")
    val port get() = server.port
    var token = "good"
    var requestAnswer = """{"state":"PENDING"}"""
    var requestStatus = 200
    var level = "admin"
    var own = "{}"
    /** Who asks for access. */
    @Volatile var requests = "[]"
    /** Each answer it was given, with what came along. */
    val answers = CopyOnWriteArrayList<String>()
    /** All the boat's data, for a test that needs more than its speed. */
    @Volatile var tree: String? = null
    /** What stands in for the server on some of its paths, such as a page from something on the way. */
    val instead = ConcurrentHashMap<String, () -> MockResponse>()

    /** Every request that carried a sign-in, or asked for one. */
    val secrets = CopyOnWriteArrayList<String>()
    val asked = CopyOnWriteArrayList<String>()
    val sent = CopyOnWriteArrayList<String>()
    @Volatile var socket: WebSocket? = null
    /** What it says about itself to each connection that asks for that. */
    val events = CopyOnWriteArrayList<String>()
    /** What the server log holds. It is sent to a connection that asks for the log, and not to any other. */
    val logs = CopyOnWriteArrayList<String>()
    /** The connection that last asked for the log. */
    @Volatile var logSocket: WebSocket? = null
    /** The connection that asked for it. */
    @Volatile var eventSocket: WebSocket? = null
    /** What it sends to each connection that asks for its notifications. */
    val raised = CopyOnWriteArrayList<String>()
    /** It says when it has sent all of them. */
    @Volatile var saysWhenDone = true
    /** Says so now, once a connection has asked. */
    @Volatile var sayDone: (() -> Unit)? = null
    /** What the boat's clock says when a connection opens. */
    @Volatile var time: String? = null
    /** What asked for the display units someone stored for a value, apart from the preferences. */
    val askedForStored = CopyOnWriteArrayList<String>()

    init {
        if (certificate != null) server.useHttps(HandshakeCertificates.Builder().heldCertificate(certificate).build().sslSocketFactory())
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request)
        }
        // A later boat can take over an address only when this one allows it, and MockWebServer doesn't for a port it picks.
        server.serverSocketFactory = object : ServerSocketFactory() {
            override fun createServerSocket() = object : ServerSocket() {
                override fun setReuseAddress(on: Boolean) = super.setReuseAddress(true)
            }
            override fun createServerSocket(port: Int) = throw UnsupportedOperationException()
            override fun createServerSocket(port: Int, backlog: Int) = throw UnsupportedOperationException()
            override fun createServerSocket(port: Int, backlog: Int, address: InetAddress?) = throw UnsupportedOperationException()
        }
        server.start(port)
    }

    fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun text(body: String) = MockResponse(200, headersOf("Content-Type", "text/plain"), body)

    private fun answer(request: RecordedRequest): MockResponse {
        asked += request.url.encodedPath
        if (request.url.queryParameter("displayUnitsOverride") == "true") askedForStored += request.url.encodedPath
        val bearer = request.headers["Authorization"]?.removePrefix("Bearer ")
        if (bearer != null) secrets += "token ${request.url.encodedPath}"
        val isIn = !isLocked || bearer == token
        instead[request.url.encodedPath]?.let { return it() }
        return when (val path = request.url.encodedPath) {
            "/signalk" -> json("""{"endpoints":{"v1":{}},"server":{"id":"signalk-server-node","version":"2.33.0"}}""")
            "/signalk/v1/stream" ->
                if (bearer != null && !isIn) json("", 401) else MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        webSocket.send("""{"name":"signalk-server","self":"$self"${time?.let { ""","timestamp":"$it"""" }.orEmpty()}}""")
                        if (request.url.queryParameter("sendMeta") != null) socket = webSocket
                        if (request.url.queryParameter("serverevents") == null) return
                        for (event in events) webSocket.send(event)
                        eventSocket = webSocket
                    }
                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = closed(webSocket)
                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) = closed(webSocket)
                    private fun closed(webSocket: WebSocket) {
                        if (eventSocket === webSocket) eventSocket = null
                    }
                    override fun onMessage(webSocket: WebSocket, text: String) {
                        sent += text
                        if (""""path":"log"""" in text) {
                            logSocket = webSocket
                            for (line in logs) webSocket.send(line)
                        }
                        val id = Json.parseToJsonElement(text)["requestId"].string ?: return
                        for (message in raised) webSocket.send(message)
                        sayDone = { webSocket.send("""{"requestId":"$id","state":"COMPLETED","statusCode":404}""") }
                        if (saysWhenDone) sayDone!!()
                    }
                }).build()
            "/skServer/loginStatus" -> json(
                when {
                    !isLocked -> """{"status":"notLoggedIn","authenticationRequired":false}"""
                    isIn -> """{"status":"loggedIn","authenticationRequired":true,"userLevel":"$level","username":"skipper"}"""
                    else -> """{"status":"notLoggedIn","authenticationRequired":true,"allowDeviceAccessRequests":true}"""
                },
            )
            "/signalk/v1/auth/login" -> {
                secrets += "password"
                if ("right" in request.body!!.utf8()) json("""{"token":"$token"}""")
                else json("""{"statusCode":401,"message":"Invalid username/password"}""", 401)
            }
            "/signalk/v1/access/requests" -> json("""{"state":"PENDING","href":"/signalk/v1/requests/7"}""", 202)
            "/signalk/v1/requests/7" -> json(requestAnswer, requestStatus)
            else -> when {
                !isIn -> json("Unauthorized", 401)
                request.method != "GET" -> {
                    answers += listOf(request.method, path, request.body?.utf8().orEmpty()).joinToString(" ").trim()
                    if (request.method == "PUT") requests = "[]"
                    when {
                        path == "/skServer/providers" -> text("Connection added")
                        path.startsWith("/skServer/providers/") -> text(if (request.method == "PUT") "Connection updated" else "Connection deleted")
                        path == "/skServer/runDiscovery" -> json("\"Discovery started\"")
                        else -> json("\"Request updated\"")
                    }
                }
                path == "/skServer/security/access/requests" -> json(requests)
                path == "/skServer/webapps" -> json("""[{"name":"kip","keywords":["signalk-webapp"]},{"name":"dock","keywords":["signalk-webapp"]}]""")
                path.startsWith("/signalk/v1/applicationData/global") -> json("""{"home":{"pages":[{"items":[{"type":"app","id":"kip"}]}]}}""")
                path.startsWith("/signalk/v1/applicationData") -> json(own)
                path.endsWith("/self/name") -> json("\"Aurora\"")
                path.endsWith("/environment/mode/value") -> json("\"night\"")
                path.endsWith("/vessels/self") -> json(tree ?: """{"navigation":{"speedOverGround":{"value":2,"${'$'}source":"gps","meta":{"units":"m/s"}}}}""")
                else -> json("""{"message":"Not found"}""", 404)
            }
        }
    }

    fun say(path: String, value: String, source: String = "gps", at: String = "2026-06-01T10:00:00Z") = socket!!.send(message(path, value, source, at))

    fun message(path: String, value: String, source: String = "gps", at: String = "2026-06-01T10:00:00Z") =
        Json.parseToJsonElement("""{"context":"$self","updates":[{"${'$'}source":"$source","timestamp":"$at","values":[{"path":"$path","value":$value}]}]}""").toString()

    fun sayMeta(path: String, fields: String) =
        socket!!.send("""{"context":"$self","updates":[{"timestamp":"2026-06-01T10:00:00Z","meta":[{"path":"$path","value":$fields}]}]}""")

    override fun close() = server.close()
}
