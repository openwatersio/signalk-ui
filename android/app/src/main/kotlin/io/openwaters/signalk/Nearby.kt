package io.openwaters.signalk

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.ext.SdkExtensions
import io.openwaters.signalk.core.Address
import io.openwaters.signalk.server.vesselId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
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

/** @property isLookingUp whether a boat has said that it is there, and where isn't known yet. */
data class Nearby(val boats: List<NearbyBoat> = emptyList(), val isLookingUp: Boolean = false)

/** The boats on this network, as they come and go. */
fun nearbyBoats(context: Context): Flow<Nearby> = callbackFlow {
    val manager = context.getSystemService(NsdManager::class.java)
    // Older ones can refuse a second lookup while one is running. Later ones allow ten requests, and two are the searches.
    val lookups = Lookups(this, atOnce = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) 1 else 8) { trySend(it) }
    val events = Channel<() -> Unit>(Channel.UNLIMITED)
    launch { for (event in events) event() }
    val listeners = listOf("http" to "_signalk-http._tcp", "https" to "_signalk-https._tcp").map { (scheme, type) ->
        object : NsdManager.DiscoveryListener {
            override fun onServiceFound(service: NsdServiceInfo) {
                events.trySend { lookups.start("${service.serviceName} $scheme") { manager.resolve(service)?.let { boat(scheme, it) } } }
            }
            override fun onServiceLost(service: NsdServiceInfo) {
                events.trySend { lookups.forget("${service.serviceName} $scheme") }
            }
            override fun onDiscoveryStarted(serviceType: String) = Unit
            override fun onDiscoveryStopped(serviceType: String) = Unit
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
        }.also { manager.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, it) }
    }
    awaitClose { listeners.forEach { listener -> runCatching { manager.stopServiceDiscovery(listener) } } }
}.conflate()

/**
 * Looks up where each service is. Android sets no time limit, so one that never answers keeps its turn until the search
 * ends, and the others need turns of their own.
 *
 * Everything here runs on [scope]'s one thread.
 */
internal class Lookups(private val scope: CoroutineScope, private val atOnce: Int, private val tell: (Nearby) -> Unit) {
    private val found = mutableMapOf<String, NearbyBoat>()
    /** What is being looked up. A service is found once for each network it's on, so it can be here more than once. */
    private val running = mutableMapOf<Job, String>()
    private val turns = Semaphore(atOnce)

    fun start(service: String, lookUp: suspend () -> NearbyBoat?) {
        val job = scope.launch(start = CoroutineStart.LAZY) {
            val job = coroutineContext.job
            val boat = turns.withPermit { if (job in running) lookUp() else null }
            // It went away meanwhile, so it doesn't come back.
            if (running.remove(job) == null) return@launch
            if (boat != null) found[service] = boat
            changed()
        }
        running[job] = service
        changed()
        job.start()
    }

    fun forget(service: String) {
        found.remove(service)
        val jobs = running.filterValues { it == service }.keys
        running -= jobs
        // Android goes on with one it can't stop, and would refuse the next.
        if (atOnce > 1) jobs.forEach { it.cancel() }
        changed()
    }

    private fun changed() = tell(
        Nearby(
            found.entries.sortedBy { it.key }.map { it.value }.groupBy { it.id }.values.map { same ->
                same.first().copy(urls = same.flatMap { it.urls }.distinct())
            },
            running.isNotEmpty(),
        ),
    )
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
    return NearbyBoat(text("vname") ?: service.serviceName, announcedSelf(text("self")), urls)
}

/** The vessel a boat says it is, as the server names it everywhere else. One that names none says nothing. */
internal fun announcedSelf(text: String?) = text?.let(::vesselId)?.ifBlank { null }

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
    val listener = object : NsdManager.ResolveListener {
        override fun onServiceResolved(resolved: NsdServiceInfo) = waiting.resume(resolved)
        override fun onResolveFailed(failed: NsdServiceInfo, errorCode: Int) = waiting.resume(null)
    }
    @Suppress("DEPRECATION") // Its replacement needs Android 14, and keeps listening where one answer is enough.
    resolveService(service, listener)
    // One that has just answered can't be stopped any more.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) waiting.invokeOnCancellation { runCatching { stopServiceResolution(listener) } }
}
