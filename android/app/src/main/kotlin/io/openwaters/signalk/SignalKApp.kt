package io.openwaters.signalk

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.pages.clearKeptDownloads
import io.openwaters.signalk.pages.clearWebApps
import io.openwaters.signalk.pages.deleteRemovedWebApps
import io.openwaters.signalk.pages.withholdSignIns
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.SignOut
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch

/** Makes what outlives a screen. Screens are handed what they need and never look here. */
class SignalKApp : Application() {
    lateinit var servers: Servers
        private set
    lateinit var alerts: Alerts
        private set
    private var isInFront = false

    override fun onCreate() {
        super.onCreate()
        deleteRemovedWebApps(this)
        clearKeptDownloads(this)
        servers = Servers(DeviceStore(this), Clients(), CoroutineScope(SupervisorJob() + Dispatchers.Default))
        // Every boat's, since the server can refuse one that isn't open.
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            servers.all.collectLatest { all ->
                all.map { session -> session.signOuts.map { session to it } }.merge()
                    .collect { (session, how) -> clearWebApps(this@SignalKApp, session, andSaved = how != SignOut.REFUSED) }
            }
        }
        alerts = Alerts(this, onChange = ::run)
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                isInFront = true
                run()
                // Android may have ended it, and only an app someone is looking at may start it.
                alerts.keepRunning()
            }

            override fun onStop(owner: LifecycleOwner) {
                isInFront = false
                run()
            }
        })
        followNetwork(getSystemService(ConnectivityManager::class.java))
        // Android brings the alarm service back after it ended the app, and nothing else comes to the front then.
        run()
    }

    /**
     * Another network can have another boat at the same address. The whole app, web apps too, stays tied to the network it
     * knows, so nothing goes out on the next one before every sign-in is withheld.
     */
    private fun followNetwork(manager: ConnectivityManager) {
        val networks = Networks<Network>()
        val main = Handler(Looper.getMainLooper())
        var last: Network? = null

        fun follow() {
            val network = networks.best
            if (network == last) return
            // Losing one leaves the app tied to it, so whatever comes next counts as a change.
            if (network != null) last = network
            servers.leave()
            withholdSignIns(servers.all.value) {
                // An even newer one has its own turn.
                if (network != null && network != last) return@withholdSignIns
                // It can be gone again already, and the app is still tied to the one before.
                if (network != null && !manager.bindProcessToNetwork(network)) {
                    last = null
                    main.postDelayed(::follow, BIND_AGAIN_MS)
                } else servers.reconnect()
            }
        }

        manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                networks.usual = network
                networks.isPrivate = capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                follow()
            }

            override fun onLost(network: Network) {
                networks.usual = null
                follow()
            }
        }, main)
        val nearby = NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
            .build()
        manager.registerNetworkCallback(nearby, object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                networks.nearby += network
                follow()
            }

            override fun onLost(network: Network) {
                networks.nearby -= network
                follow()
            }
        }, main)
    }

    private fun run() {
        servers.isRunning = isInFront || alerts.isOn
    }

    private companion object {
        const val BIND_AGAIN_MS = 1000L
    }
}
