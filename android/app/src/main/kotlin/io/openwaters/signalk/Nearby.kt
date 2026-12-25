package io.openwaters.signalk

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.ext.SdkExtensions
import io.openwaters.signalk.core.Address
import io.openwaters.signalk.server.vesselId
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import java.net.Inet6Address
import java.net.InetAddress
import kotlin.coroutines.resume

/** A boat that says on the network that it is there. */
data class NearbyBoat(
    val name: String,
    /** The vessel's own ID, when it says it. A boat that says it both ways, http and https, is one boat. */
    val self: String?,
    /** Where it can be, the address most likely to last first. */
    val urls: List<String>,
) {
    /** Tells it from the others, also from one with its name. More addresses can turn up later. */
    val id get() = self ?: urls.first()
}

/** The boats on this network, as they come and go. */
fun nearbyBoats(context: Context): Flow<List<NearbyBoat>> = callbackFlow {
    val manager = context.getSystemService(NsdManager::class.java)
    /** Only touched as [events] are taken one at a time, so a service that goes while it is looked up doesn't come back. */
    val found = mutableMapOf<String, NearbyBoat>()
    fun tell() {
        trySend(
            found.entries.sortedBy { it.key }.map { it.value }.groupBy { it.id }.values.map { same ->
                same.first().copy(urls = same.flatMap { it.urls }.distinct())
            },
        )
    }
    val events = Channel<suspend () -> Unit>(Channel.UNLIMITED)
    // Android 12 and older look up one at a time too, and refuse a second.
    launch { for (event in events) event() }
    val listeners = listOf("http" to "_signalk-http._tcp", "https" to "_signalk-https._tcp").map { (scheme, type) ->
        object : NsdManager.DiscoveryListener {
            override fun onServiceFound(service: NsdServiceInfo) {
                events.trySend {
                    manager.resolve(service)?.let { boat(scheme, it) }?.let {
                        found["${service.serviceName} $scheme"] = it
                        tell()
                    }
                }
            }
            override fun onServiceLost(service: NsdServiceInfo) {
                events.trySend { if (found.remove("${service.serviceName} $scheme") != null) tell() }
            }
            override fun onDiscoveryStarted(serviceType: String) = Unit
            override fun onDiscoveryStopped(serviceType: String) = Unit
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
        }.also { manager.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, it) }
    }
    awaitClose { listeners.forEach { listener -> runCatching { manager.stopServiceDiscovery(listener) } } }
}

private fun boat(scheme: String, service: NsdServiceInfo): NearbyBoat? {
    fun text(key: String) = service.attributes[key]?.decodeToString()?.ifBlank { null }
    // The name came to Android 13 and later in an update of its own, so its number tells and Android's doesn't.
    val canName = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && SdkExtensions.getExtensionVersion(Build.VERSION_CODES.TIRAMISU) >= 17
    val named = if (canName) service.hostname?.removeSuffix(".local") else null
    val hosts = listOfNotNull(named?.let { "$it.local" }) + service.addresses.map {
        val address = it.hostAddress!!.substringBefore('%')
        if (it is Inet6Address) "[$address]" else address
    }
    val urls = urlsOf(scheme, hosts, service.port).ifEmpty { return null }
    return NearbyBoat(text("vname") ?: service.serviceName, text("self")?.let(::vesselId), urls)
}

/** By the same rules as an address someone types, so one that can't be used isn't listed. */
internal fun urlsOf(scheme: String, hosts: List<String>, port: Int) =
    hosts.flatMap { (Address.of("$scheme://$it:$port") as? Address.Candidates)?.urls.orEmpty() }

private val NsdServiceInfo.addresses: List<InetAddress>
    get() {
        @Suppress("DEPRECATION") // The only way before Android 14.
        val all = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) hostAddresses else listOfNotNull(host)
        // A link-local address only means something together with the network it's on, which an address can't say.
        return all.filter { !it.isLinkLocalAddress || it !is Inet6Address }.sortedBy { it is Inet6Address }
    }

private suspend fun NsdManager.resolve(service: NsdServiceInfo): NsdServiceInfo? = suspendCancellableCoroutine { waiting ->
    @Suppress("DEPRECATION") // Its replacement needs Android 14, and keeps listening where one answer is enough.
    resolveService(service, object : NsdManager.ResolveListener {
        override fun onServiceResolved(resolved: NsdServiceInfo) = waiting.resume(resolved)
        override fun onResolveFailed(failed: NsdServiceInfo, errorCode: Int) = waiting.resume(null)
    })
}
