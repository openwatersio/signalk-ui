package io.openwaters.signalk.alerts

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.getSystemService
import io.openwaters.signalk.MainActivity
import io.openwaters.signalk.R
import io.openwaters.signalk.SignalKApp
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.BoatNotifications
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.icon
import io.openwaters.signalk.label
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Keeps the app connected to every boat with the phone locked, and turns what they raise into Android notifications. */
class AlertService : Service() {
    private val scope = MainScope()
    private val servers: Servers get() = (application as SignalKApp).servers
    private lateinit var manager: NotificationManager
    /** Without it the phone sleeps between messages, and can't notice that a boat has gone silent. */
    private lateinit var awake: PowerManager.WakeLock

    /** What is up, by tag, so a louder one can sound again. */
    private val shown = mutableMapOf<String, AlertLevel>()
    private val stopped = StoppedAlerts()
    private var listening = "Connecting…"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        manager = getSystemService()!!
        AlertLevel.createChannels(this)
        awake = getSystemService<PowerManager>()!!.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "signalk:alerts").apply { setReferenceCounted(false) }
        // The last run may have left some up. One that ended since goes once its boat has answered.
        for (left in manager.activeNotifications) if (left.tag != null)
            AlertLevel.entries.find { it.channel == left.notification.channelId }?.let { shown[left.tag] = it }
        scope.launch {
            // The demo's are nobody's to answer.
            servers.all.map { all -> all.filter { !it.saved.value.isDemo } }.collectLatest { sessions ->
                if (sessions.isEmpty()) awake.release() else @Suppress("WakelockTimeout") awake.acquire()
                val known = sessions.map { it.id }.toSet()
                shown.keys.filter { it.substringBefore(' ') !in known && it != TEST }.forEach(::end)
                coroutineScope {
                    launch { sayWhoIsListening(sessions) }
                    for (session in sessions) {
                        launch { session.state.map { it.connection to it.notifications }.distinctUntilChanged().collect { (connection, all) ->
                            // A boat that hasn't answered yet says nothing about what it raised before.
                            if (connection == Connection.OPEN || all.ordered.isNotEmpty()) show(session, all)
                        } }
                        launch { watchForSilence(session) }
                    }
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Every start has to be answered with a notification within seconds.
        listen(listening)
        if (intent?.action == STOP) stop(intent.getStringExtra(TAG).orEmpty())
        if (intent?.action == TEST) scope.launch {
            delay(TEST_DELAY)
            raise(TEST, null, AlertLevel.SOUNDING, "Test alarm", "This is how an alarm from the boat reaches you.", R.drawable.ic_alarm)
            if (!(application as SignalKApp).alerts.isOn) stopSelf()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        awake.release()
        for (tag in shown.keys.toList()) if (tag != TEST) end(tag)
        super.onDestroy()
    }

    private fun show(session: Session, all: BoatNotifications) {
        val wanted = all.ordered.filter { !it.isAcknowledged }.associateBy { tagOf(session, it) }
        shown.keys.filter { it.startsWith("${session.id} ") && it !in wanted && it != lostTag(session) }.forEach(::end)
        for ((tag, notification) in wanted) {
            val name = session.saved.value.name.takeIf { servers.all.value.count { !it.saved.value.isDemo } > 1 }
            raise(tag, session, AlertLevel.of(notification), notification.title, listOfNotNull(about(notification), name).joinToString(" · "), notification.level.icon)
        }
    }

    private fun about(notification: BoatNotification) =
        if (notification.subjectName in notification.title) notification.level.label
        else "${notification.level.label} · ${notification.subjectName}"

    /** A boat that can't be heard can't raise an alarm, so losing one is an alert too. */
    private suspend fun watchForSilence(session: Session) =
        session.state.map { it.connection == Connection.OPEN }.distinctUntilChanged().collectLatest { isOpen ->
            if (isOpen) return@collectLatest end(lostTag(session))
            delay(SILENCE_LIMIT)
            val name = session.saved.value.name
            val isLocked = session.state.value.connection == Connection.LOCKED
            raise(
                lostTag(session), session, AlertLevel.SOUNDING, if (isLocked) "Sign in to $name again" else "Lost $name",
                "Alarms can’t reach this ${resources.configuration.deviceName} until it’s connected again.", R.drawable.ic_warning,
            )
        }

    /** Someone here has had enough of one. The boat's own alarm goes on. */
    private fun stop(tag: String) {
        shown[tag]?.let { stopped.stop(tag, it) }
        manager.cancel(tag, ID)
        if (!(application as SignalKApp).alerts.isOn) stopSelf()
    }

    private fun raise(tag: String, session: Session?, level: AlertLevel, title: String, text: String, icon: Int) {
        val before = shown[tag]
        // Android keeps an alert's first channel, so one that rises or is silenced has to start over.
        if (before != null && before != level) manager.cancel(tag, ID)
        shown[tag] = level
        if (stopped.staysStopped(tag, level)) return
        val open = PendingIntent.getActivity(
            this, tag.hashCode(), MainActivity.notificationsOf(this, session?.id.orEmpty()),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(this, level.channel).setSmallIcon(icon).setContentTitle(title).setContentText(text)
            .setContentIntent(open).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setGroup(session?.id ?: TEST)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setCategory(if (level.isAlarm) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_STATUS)
            .setPriority(if (level.isAlarm) NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_DEFAULT)
            // The same one again, such as after the connection was lost for a moment, makes no sound.
            .setOnlyAlertOnce(true).setAutoCancel(session == null)
            .apply {
                if (session == null) setTimeoutAfter(TEST_LENGTH.inWholeMilliseconds)
                else setDeleteIntent(PendingIntent.getService(this@AlertService, tag.hashCode(), stopping(this@AlertService, tag), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            }
            .apply { if (level == AlertLevel.REACHING_OUT) setFullScreenIntent(AlarmActivity.over(this@AlertService, tag, session, title, text), true) }
            .build()
        // Android repeats the sound until someone touches it.
        if (level == AlertLevel.REACHING_OUT) notification.flags = notification.flags or Notification.FLAG_INSISTENT
        manager.notify(tag, ID, notification)
    }

    private fun end(tag: String) {
        shown.remove(tag)
        stopped.forget(tag)
        manager.cancel(tag, ID)
    }

    private suspend fun sayWhoIsListening(sessions: List<Session>) =
        if (sessions.isEmpty()) listen("Add a boat to hear its alarms") else combine(sessions.map { session -> combine(session.saved, session.state) { saved, state -> saved.name to (state.connection == Connection.OPEN) } }) { it.toList() }
            .distinctUntilChanged().collect { boats ->
                listen(boats.joinToString("\n") { (name, isOpen) -> if (isOpen) "$name is connected" else "$name can’t be reached" })
            }

    private fun listen(text: String) {
        listening = text
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(this, AlertLevel.LISTENING).setSmallIcon(R.drawable.ic_design)
            .setContentTitle("Listening for alarms").setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open).setOngoing(true).setSilent(true).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).build()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0
        ServiceCompat.startForeground(this, LISTENING_ID, notification, type)
    }

    companion object {
        const val TEST = "test"
        private const val STOP = "stop"
        private const val TAG = "tag"
        private const val ID = 1
        private const val LISTENING_ID = 2
        private val TEST_DELAY = 10.seconds
        private val TEST_LENGTH = 1.minutes
        private val SILENCE_LIMIT = 1.minutes

        fun intent(context: Context) = Intent(context, AlertService::class.java)
        /** Stops one alert on this phone, by its tag. */
        fun stopping(context: Context, tag: String): Intent = intent(context).setAction(STOP).putExtra(TAG, tag)
        fun tagOf(session: Session, notification: BoatNotification) = "${session.id} ${notification.key}"
        private fun lostTag(session: Session) = "${session.id} lost"
    }
}
