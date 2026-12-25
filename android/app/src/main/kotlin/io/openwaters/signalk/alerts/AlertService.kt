package io.openwaters.signalk.alerts

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.getSystemService
import io.openwaters.signalk.MainActivity
import io.openwaters.signalk.R
import io.openwaters.signalk.SignalKApp
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.icon
import io.openwaters.signalk.label
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.SessionState
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** How one is up on this phone. A warning without sound shares its level with one that has a soft one. */
private data class Shown(val level: AlertLevel, val priority: UrgentLevel, val isSilent: Boolean = false)

/** Keeps the app connected to every boat with the phone locked, and turns what they raise into Android notifications. */
class AlertService : Service() {
    private val scope = MainScope()
    private val servers: Servers get() = (application as SignalKApp).servers
    private lateinit var manager: NotificationManager
    /** Without it the phone sleeps between messages, and can't notice that a boat has gone silent. */
    private lateinit var awake: PowerManager.WakeLock

    /** What is up, by tag, so a louder one can sound again. */
    private val shown = mutableMapOf<String, Shown>()
    private val stopped = StoppedAlerts()
    /** The words each went up with. */
    private val said = mutableMapOf<String, String>()
    /** The last of each, to tell when another was raised in its place. */
    private val last = mutableMapOf<String, BoatNotification>()
    /** The ones that sound until someone answers. */
    private val insistent = mutableMapOf<String, Notification>()
    private var soundingAgain: Job? = null
    private var listening = "Connecting…"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        manager = getSystemService()!!
        AlertLevel.createChannels(this)
        awake = getSystemService<PowerManager>()!!.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "signalk:alerts").apply { setReferenceCounted(false) }
        // The last run may have left some up. One that ended since goes once its boat has answered.
        for (left in manager.activeNotifications) if (left.tag != null)
            AlertLevel.entries.find { it.channel == left.notification.channelId }?.let { shown[left.tag] = Shown(it, UrgentLevel.entries[left.notification.extras.getInt(PRIORITY)]) }
        scope.launch {
            // The demo's are nobody's to answer.
            servers.all.map { all -> all.filter { !it.saved.value.isDemo } }.collectLatest { sessions ->
                if (sessions.isEmpty()) awake.release() else @Suppress("WakelockTimeout") awake.acquire()
                val known = sessions.map { it.id }.toSet()
                shown.keys.filter { it.substringBefore(' ') !in known && it != TEST }.forEach(::end)
                coroutineScope {
                    launch { sayWhoIsListening(sessions) }
                    for (session in sessions) {
                        launch { session.state.map { it.copy(conditions = null, access = null) }.distinctUntilChanged().collectLatest { state ->
                            // A boat that hasn't answered yet says nothing about what it raised before.
                            if (state.connection == Connection.OPEN || state.notifications.ordered.isNotEmpty()) climb(session, state)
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
        if (intent?.action == STOP) stop(intent.getStringExtra(TAG).orEmpty(), UrgentLevel.entries[intent.getIntExtra(PRIORITY, 0)])
        if (intent?.action == TEST) scope.launch {
            delay(TEST_DELAY)
            raise(TEST, null, Shown(AlertLevel.SOUNDING, UrgentLevel.ALARM), "Test alarm", "This is how an alarm from the boat reaches you.", R.drawable.ic_alarm)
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

    /** Shows them, and again each time one that nobody answers gets louder. */
    private suspend fun climb(session: Session, state: SessionState) {
        while (true) {
            val now = System.currentTimeMillis()
            show(session, state, now)
            val next = state.notifications.ordered.mapNotNull { state.climbs.nextStep(it, now) }.minOrNull() ?: return
            delay((next - now).milliseconds)
        }
    }

    private fun show(session: Session, state: SessionState, now: Long) {
        val wanted = state.notifications.ordered.filter { !it.isAcknowledged }.associateBy { tagOf(session, it) }
        shown.keys.filter { it.startsWith("${session.id} ") && it !in wanted && it != lostTag(session) }.forEach(::end)
        for ((tag, notification) in wanted) {
            if (notification.waitsForWords && notification.subject in state.learning) continue
            // It may have been answered while the boat was out of reach, so it gets no louder until it's heard again.
            if (state.isCatchingUp && tag in shown) continue
            if (last[tag]?.let(notification::isAnother) == true) end(tag)
            last[tag] = notification
            val name = session.saved.value.name.takeIf { servers.all.value.count { !it.saved.value.isDemo } > 1 }
            val attempt = state.climbs.attempt(notification, now)
            val level = AlertLevel.of(attempt.attention) ?: continue
            raise(tag, session, Shown(level, notification.level, !attempt.makesSound), state.titleOf(notification), listOfNotNull(about(notification, state), name).joinToString(" · "), notification.level.icon)
        }
    }

    private fun about(notification: BoatNotification, state: SessionState) =
        if (state.subjectNameOf(notification) in state.titleOf(notification)) notification.level.label
        else "${notification.level.label} · ${state.subjectNameOf(notification)}"

    /** A boat that can't be heard can't raise an alarm, so losing one is an alert too. */
    private suspend fun watchForSilence(session: Session) =
        session.state.map { it.connection == Connection.OPEN }.distinctUntilChanged().collectLatest { isOpen ->
            if (isOpen) return@collectLatest end(lostTag(session))
            delay(SILENCE_LIMIT)
            val name = session.saved.value.name
            val isLocked = session.state.value.connection == Connection.LOCKED
            raise(
                lostTag(session), session, Shown(AlertLevel.SOUNDING, UrgentLevel.ALARM), if (isLocked) "Sign in to $name again" else "Lost $name",
                "Alarms can’t reach this ${resources.configuration.deviceName} until it’s connected again.", R.drawable.ic_warning,
            )
        }

    /** Someone here has had enough of one. The boat's own alarm goes on. */
    private fun stop(tag: String, priority: UrgentLevel) {
        val up = shown[tag]
        // It got worse while they were putting it away, and they haven't seen that yet.
        if (up != null && up.priority > priority) return
        // One that has ended by now says nothing about the next.
        if (up != null) stopped.stop(tag, up.priority)
        takeDown(tag)
        if (!(application as SignalKApp).alerts.isOn) stopSelf()
    }

    private fun raise(tag: String, session: Session?, now: Shown, title: String, text: String, icon: Int) {
        val level = now.level
        val before = shown[tag]
        // Android keeps an alert's first channel, so one that rises or is silenced has to start over.
        if (before != null && before != now) takeDown(tag)
        shown[tag] = now
        if (stopped.staysStopped(tag, now.priority)) return
        // Android stops the sound of one that is only posted again.
        if (session != null && before == now && said[tag] == "$title\n$text") return
        said[tag] = "$title\n$text"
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
            .setOnlyAlertOnce(level != AlertLevel.REACHING_OUT).setSilent(now.isSilent).setAutoCancel(session == null)
            .addExtras(Bundle().apply { putInt(PRIORITY, now.priority.ordinal) })
            .apply {
                if (session == null) setTimeoutAfter(TEST_LENGTH.inWholeMilliseconds)
                else setDeleteIntent(PendingIntent.getService(this@AlertService, tag.hashCode(), stopping(this@AlertService, tag, now.priority), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            }
            .apply { if (level == AlertLevel.REACHING_OUT) setFullScreenIntent(AlarmActivity.over(this@AlertService, tag, now.priority, session, title, text, icon), true) }
            .build()
        // Android repeats the sound until someone touches it.
        if (level == AlertLevel.REACHING_OUT) notification.flags = notification.flags or Notification.FLAG_INSISTENT
        manager.notify(tag, ID, notification)
        if (level == AlertLevel.REACHING_OUT) insistent[tag] = notification
        if (!now.isSilent) soundAgain()
    }

    private fun takeDown(tag: String) {
        manager.cancel(tag, ID)
        said.remove(tag)
        if (insistent.remove(tag) != null) soundAgain()
    }

    /**
     * Android plays one sound at a time, so any other ends the one that should go on until someone answers. That one can also
     * have been muted itself, for coming too soon after another.
     */
    private fun soundAgain() {
        soundingAgain?.cancel()
        soundingAgain = scope.launch {
            delay(SOUND_GAP)
            // The newest of those that are as urgent.
            val (tag, notification) = insistent.entries.sortedBy { shown[it.key]?.priority ?: UrgentLevel.ALERT }.lastOrNull() ?: return@launch
            manager.notify(tag, ID, notification)
        }
    }

    private fun end(tag: String) {
        shown.remove(tag)
        stopped.forget(tag)
        last.remove(tag)
        takeDown(tag)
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
        private const val PRIORITY = "priority"
        private const val ID = 1
        private const val LISTENING_ID = 2
        private val TEST_DELAY = 10.seconds
        private val TEST_LENGTH = 1.minutes
        private val SILENCE_LIMIT = 1.minutes
        /** Android mutes a sound that comes within a second of the app's last one. */
        private val SOUND_GAP = 1200.milliseconds

        fun intent(context: Context) = Intent(context, AlertService::class.java)
        /** Stops one alert on this phone, by its tag and the priority it had when someone saw it. */
        fun stopping(context: Context, tag: String, priority: UrgentLevel): Intent =
            // Android tells intents apart by their data and not by their extras.
            intent(context).setAction(STOP).setData(Uri.fromParts("alert", tag, priority.name)).putExtra(TAG, tag).putExtra(PRIORITY, priority.ordinal)
        fun tagOf(session: Session, notification: BoatNotification) = "${session.id} ${notification.key}"
        private fun lostTag(session: Session) = "${session.id} lost"
    }
}
