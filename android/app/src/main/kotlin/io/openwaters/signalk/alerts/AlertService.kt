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
import android.os.SystemClock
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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** How one is up on this phone. A warning without sound shares its level with one that has a soft one. */
private data class Shown(val level: AlertLevel, val priority: UrgentLevel, val isSilent: Boolean = false) : Comparable<Shown> {
    override fun compareTo(other: Shown) = compareValuesBy(this, other, { it.priority }, { it.level }, { !it.isSilent })
}

/** One as it goes to Android before its turn to sound, and as it does then, when it is to sound at all. */
private class Notice(val silent: Notification, val loud: Notification?)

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
    /** The words each that is up went up with. */
    private val said = mutableMapOf<String, String>()
    /** The last of each, to tell when another was raised in its place. */
    private val last = mutableMapOf<String, BoatNotification>()
    private val sounding = Sounding()
    /** What to post for each that may have to sound again. */
    private val loud = mutableMapOf<String, Notice>()
    /** Those that went up without the sound they should have. */
    private val muted = mutableSetOf<String>()
    /** Each boat's heading, and the name it has there. */
    private val headings = mutableMapOf<String, Pair<String, Notification>>()
    private val room = Room<Shown>(MOST_UP)
    /** Raises each again, once there is room for it. */
    private val again = mutableMapOf<String, () -> Unit>()
    /** When each last got new words, by the phone's time since it started. */
    private val wordedAt = mutableMapOf<String, Long>()
    /** Those with new words that wait until the sound has had time. */
    private val rewording = mutableMapOf<String, Job>()
    private var soundingAgain: Job? = null
    private val posted = Posted<Notice>()
    private var checking: Job? = null
    private var listening = "Connecting…"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        manager = getSystemService()!!
        AlertLevel.createChannels(this)
        awake = getSystemService<PowerManager>()!!.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "signalk:alerts").apply { setReferenceCounted(false) }
        // The last run may have left some up. One that ended since goes once its boat has answered.
        for (left in manager.activeNotifications) if (left.tag != null && left.id == ID)
            AlertLevel.entries.find { it.channel == left.notification.channelId }?.let {
                shown[left.tag] = Shown(it, UrgentLevel.entries[left.notification.extras.getInt(PRIORITY)])
                _up.update { it + (left.tag to Up(left.notification.extras.getLong(SINCE), shown.getValue(left.tag).priority)) }
                // What it says now is still to be heard.
                said[left.tag] = ""
            }
        // Only once all are known, since a heading that goes takes the alerts under it along.
        for ((tag, up) in shown.toMap()) if (tag != TEST) room.enter(tag, up, isAlwaysIn = true, ::makeWay)
        for (left in manager.activeNotifications) if (left.id == HEADING_ID) unhead(left.tag)
        scope.launch {
            // The demo's are nobody's to answer.
            servers.own.collectLatest { sessions ->
                if (sessions.isEmpty()) awake.release() else @Suppress("WakelockTimeout") awake.acquire()
                val known = sessions.map { it.id }.toSet()
                shown.keys.filter { it.substringBefore(' ') !in known && it != TEST }.forEach(::end)
                coroutineScope {
                    launch { sayWhoIsListening(sessions) }
                    for (session in sessions) {
                        launch { session.state.map { it.copy(conditions = null, requests = null, requestsError = null) }.distinctUntilChanged().collectLatest { state ->
                            // A boat that hasn't answered yet says nothing about what it raised before.
                            if (state.connection == Connection.OPEN || state.notifications.ordered.isNotEmpty()) climb(session, state)
                        } }
                        launch { watchForSilence(session) }
                        launch { session.saved.map { it.name }.distinctUntilChanged().collect { if (session.id in headings) head(session) } }
                    }
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Every start has to be answered with a notification within seconds.
        listen(listening)
        if (intent?.action == STOP) stop(intent.getStringExtra(TAG).orEmpty(), UrgentLevel.entries[intent.getIntExtra(PRIORITY, 0)], intent.getLongExtra(SINCE, 0))
        if (intent?.action == TEST) scope.launch {
            delay(TEST_DELAY)
            // One from a moment ago would keep it quiet.
            end(TEST)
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
        // One left up by the last run ends only once the boat has said everything. One heard in this run is gone only if the boat said so.
        shown.keys.filter { it.startsWith("${session.id} ") && it !in wanted && it != lostTag(session) && (!state.isCatchingUp || it in last) }.forEach(::end)
        for ((tag, notification) in wanted) {
            if (notification.waitsForWords && notification.subject in state.learning) continue
            // It may have been answered while the boat was out of reach, so it gets no louder until it's heard again.
            if (state.isCatchingUp && notification.key !in state.heardAgain && tag in shown) continue
            if (last[tag]?.let(notification::isAnother) == true) end(tag)
            last[tag] = notification
            val name = session.saved.value.name.takeIf { servers.all.value.count { !it.saved.value.isDemo } > 1 }
            val attempt = state.attempt(notification, now)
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
            val level = if (session.state.value.isVisitor) AlertLevel.SHOWN else AlertLevel.SOUNDING
            raise(
                lostTag(session), session, Shown(level, UrgentLevel.ALARM), if (isLocked) "Sign in to $name again" else "Lost $name",
                "Alarms can’t reach this ${resources.configuration.deviceName} until it’s connected again.", R.drawable.ic_warning,
            )
        }

    /** Someone here has had enough of one. The boat's own alarm goes on. */
    private fun stop(tag: String, priority: UrgentLevel, wentUp: Long) {
        val up = shown[tag]
        // The one they put away has ended, and another took its place before word of it got here.
        if (up != null && _up.value[tag]?.since != wentUp) return
        // It got worse while they were putting it away, and they haven't seen that yet.
        if (up != null && up.priority > priority) return
        // One that has ended by now says nothing about the next.
        if (up != null) stopped.stop(tag, up.priority)
        takeDown(tag)
        unhead(tag.substringBefore(' '))
        leaveRoom(tag)
        if (!(application as SignalKApp).alerts.isOn) stopSelf()
    }

    private fun raise(tag: String, session: Session?, now: Shown, title: String, text: String, icon: Int) {
        val level = now.level
        val before = shown[tag]
        // Android keeps an alert's first channel, so one that rises or is silenced has to start over.
        if (before != null && before != now) takeDown(tag)
        shown[tag] = now
        val wentUp = _up.value[tag]?.since ?: System.currentTimeMillis()
        _up.update { it + (tag to Up(wentUp, now.priority, title, text, icon)) }
        if (session != null) again[tag] = { raise(tag, session, now, title, text, icon) }
        if (stopped.staysStopped(tag, now.priority)) return
        // It would take a turn to sound, and room, from one that Android does show.
        if (isOff(level.channel)) {
            takeDown(tag)
            unhead(tag.substringBefore(' '))
            return leaveRoom(tag)
        }
        // Android starts the sound of one that insists over each time it is posted.
        if (session != null && before == now && said[tag] == "$title\n$text") return
        // New words start the sound of one that insists over, and an anchor alarm that counts the distance has some every second.
        val left = sounding.untilNewWords(wordedAt[tag] ?: 0, SystemClock.elapsedRealtime())
        if (level == AlertLevel.REACHING_OUT && before == now && tag in wordedAt && left > 0) {
            if (rewording[tag]?.isActive != true) rewording[tag] = scope.launch {
                delay(left.milliseconds)
                rewording.remove(tag)
                again[tag]?.invoke()
            }
            return
        }
        if (session != null && !room.enter(tag, now, isAlwaysIn = tag == lostTag(session), ::makeWay)) return
        // One that calmed down may hold the place of one that waits and is more urgent.
        if (before != null && now < before) fillRoom()
        wordedAt[tag] = SystemClock.elapsedRealtime()
        // One that Android dropped would come up as a new one, with a sound whether or not it's its turn.
        val isGone = posted.isInDoubt(tag, System.currentTimeMillis()) && manager.activeNotifications.none { it.tag == tag }
        val isUp = said.put(tag, "$title\n$text") != null && !isGone
        val insists = level == AlertLevel.REACHING_OUT
        // New words alone make no sound, and a test is always heard.
        val isNews = session != null && (insists || before != now || !isUp) && !now.isSilent
        // It still waits for its turn, and Android may have dropped it, which would make this a new one.
        val isWaiting = tag in muted && !isNews
        val maySound = !now.isSilent && !isWaiting && (!isNews || sounding.wants(tag, now.priority, level, SystemClock.elapsedRealtime()))
        val open = PendingIntent.getActivity(
            this, tag.hashCode(), MainActivity.notificationsOf(this, session?.id.orEmpty(), last[tag]?.key),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val builder = NotificationCompat.Builder(this, level.channel).setSmallIcon(icon).setContentTitle(title).setContentText(text)
            .setContentIntent(open).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setGroup(session?.id ?: TEST)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setCategory(if (level.isAlarm) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_STATUS)
            .setPriority(if (level.isAlarm) NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_DEFAULT)
            // The same one again, such as after the connection was lost for a moment, makes no sound.
            .setOnlyAlertOnce(!insists).setAutoCancel(session == null)
            .addExtras(Bundle().apply { putInt(PRIORITY, now.priority.ordinal); putLong(SINCE, wentUp) })
            .apply {
                if (session == null) setTimeoutAfter(TEST_LENGTH.inWholeMilliseconds)
                else setDeleteIntent(PendingIntent.getService(this@AlertService, tag.hashCode(), stopping(this@AlertService, tag, now.priority, wentUp), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            }
            .apply { if (insists) setFullScreenIntent(AlarmActivity.over(this@AlertService, tag, now.priority, wentUp, session, title, text, icon), true) }
        // New words go on one that may be sounding, which a silent one would end.
        val silent = insistently(builder.setSilent(isNews || isWaiting || now.isSilent).build(), insists)
        if (!now.isSilent) loud[tag] = Notice(
            insistently(builder.setSilent(true).build(), insists), insistently(builder.setSilent(false).setOnlyAlertOnce(false).build(), insists),
        )
        val notice = Notice(silent, loud[tag]?.loud.takeIf { isNews || isWaiting })
        posted.add(tag, notice, System.currentTimeMillis())
        if (session != null) head(session)
        post(tag, notice, maySound)
        if (session == null) sounding.interrupted(SystemClock.elapsedRealtime())
        if (isNews || session == null) giveSoundBack(isAfterSound = maySound)
    }

    /**
     * A silent heading for the boat's alerts. Without one Android adds its own, which makes the sound of an alarm once and ends
     * that of an emergency.
     */
    private fun head(session: Session) {
        val name = session.saved.value.name
        if (headings[session.id]?.let { (last, heading) -> last == name && !isOff(heading.channelId) } == true) return
        // Any kind that is on will do, since the heading makes no sound on it either.
        val channel = (listOf(AlertLevel.HEADING) + AlertLevel.entries.map { it.channel }).find { !isOff(it) } ?: return
        val open = PendingIntent.getActivity(
            this, session.id.hashCode(), MainActivity.notificationsOf(this, session.id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val heading = NotificationCompat.Builder(this, channel).setSmallIcon(R.drawable.ic_design).setContentTitle(name)
            .setContentIntent(open).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setGroup(session.id).setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN).setSilent(true).build()
        headings[session.id] = name to heading
        manager.notify(session.id, HEADING_ID, heading)
    }

    /** Takes a boat's heading down after the last of its alerts, since Android would leave it up alone. */
    private fun unhead(boat: String) {
        if (said.keys.any { it.substringBefore(' ') == boat && !isMissing(it) }) return
        headings.remove(boat)
        manager.cancel(boat, HEADING_ID)
    }

    /** Whether Android never put one up. One whose new words it refused is still there. */
    private fun isMissing(tag: String) = posted.isRefused(tag) && manager.activeNotifications.none { it.id == ID && it.tag == tag }

    /** Whether someone turned a kind of alert off in Android's settings, so nothing of it shows. */
    private fun isOff(channel: String) =
        !manager.areNotificationsEnabled() || manager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE

    /** One comes down for another that is more urgent. */
    private fun makeWay(tag: String) {
        takeDown(tag)
        unhead(tag.substringBefore(' '))
    }

    private fun post(tag: String, notice: Notice, withSound: Boolean) {
        if (notice.loud != null) if (withSound) muted -= tag else muted += tag
        manager.notify(tag, ID, if (withSound) notice.loud ?: notice.silent else notice.silent)
        if (checking?.isActive != true) checking = scope.launch {
            while (!posted.isEmpty) {
                delay(CHECK_AFTER)
                postDropped()
            }
        }
    }

    /** The most urgent go first, since Android takes only a few at once. */
    private fun postDropped() {
        val active = manager.activeNotifications
        for ((boat, heading) in headings.toMap()) if (active.none { it.id == HEADING_ID && it.tag == boat }) {
            if (isOff(heading.second.channelId)) servers.all.value.find { it.id == boat }?.let(::head)
            else manager.notify(boat, HEADING_ID, heading.second)
        }
        val refused = mutableListOf<String>()
        val dropped = posted.dropped(active.filter { it.tag != null && it.id == ID }.associate { it.tag to it.postTime }, System.currentTimeMillis(), refused::add)
        // One that never came up has no turn to sound, which others wait for.
        for (tag in refused.filter(::isMissing)) {
            sounding.ended(tag)
            unhead(tag.substringBefore(' '))
            giveSoundBack(isAfterSound = false)
        }
        for ((tag, notice) in dropped.entries.sortedByDescending { shown[it.key] }) {
            val now = shown[tag] ?: continue
            val maySound = notice.loud != null && sounding.wants(tag, now.priority, now.level, SystemClock.elapsedRealtime())
            post(tag, notice, maySound)
            giveSoundBack(isAfterSound = maySound)
        }
    }

    private fun takeDown(tag: String) {
        posted.ended(tag)
        manager.cancel(tag, ID)
        said.remove(tag)
        loud.remove(tag)
        muted.remove(tag)
        wordedAt.remove(tag)
        rewording.remove(tag)?.cancel()
        sounding.ended(tag)
        giveSoundBack(isAfterSound = false)
    }

    /** Others that wait for room go up once whatever else ends now has. */
    private fun leaveRoom(tag: String) {
        room.leave(tag)
        fillRoom()
    }

    private fun fillRoom() {
        scope.launch {
            while (true) {
                val next = room.next() ?: return@launch
                again[next]?.invoke()
                if (next == room.next()) room.leave(next)
            }
        }
    }

    /** Android repeats the sound until someone touches it. */
    private fun insistently(notification: Notification, insists: Boolean) =
        notification.apply { if (insists) flags = flags or Notification.FLAG_INSISTENT }

    /** Only a sound puts it off, or whatever else goes on could do so for good. */
    private fun giveSoundBack(isAfterSound: Boolean) {
        if (!sounding.isOwed || !isAfterSound && soundingAgain?.isActive == true) return
        soundingAgain?.cancel()
        soundingAgain = scope.launch {
            delay(Sounding.GAP.milliseconds)
            val tag = sounding.giveBack(SystemClock.elapsedRealtime()) ?: return@launch
            val notice = loud[tag] ?: return@launch
            if (shown[tag]?.let { isOff(it.level.channel) } == true) {
                soundingAgain = null
                sounding.ended(tag)
                return@launch giveSoundBack(isAfterSound = false)
            }
            // Android opens the alarm's screen, or pops one up, only for one that is new.
            if (tag in muted) manager.cancel(tag, ID)
            posted.again(tag, notice, System.currentTimeMillis())
            post(tag, notice, withSound = true)
        }
    }

    private fun end(tag: String) {
        shown.remove(tag)
        stopped.forget(tag)
        last.remove(tag)
        _up.update { it - tag }
        again.remove(tag)
        takeDown(tag)
        unhead(tag.substringBefore(' '))
        leaveRoom(tag)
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

    /**
     * One that is up, and what it says now.
     *
     * @property since when it went up, which tells it from the next one with its tag.
     */
    data class Up(val since: Long, val priority: UrgentLevel, val title: String? = null, val text: String? = null, val icon: Int? = null)

    companion object {
        private val _up = MutableStateFlow(emptyMap<String, Up>())
        /** Those that are up, by tag. */
        val up: StateFlow<Map<String, Up>> = _up.asStateFlow()

        const val TEST = "test"
        private const val STOP = "stop"
        private const val TAG = "tag"
        private const val PRIORITY = "priority"
        private const val SINCE = "since"
        private const val ID = 1
        private const val LISTENING_ID = 2
        private const val HEADING_ID = 3
        private val TEST_DELAY = 10.seconds
        private val TEST_LENGTH = 1.minutes
        private val SILENCE_LIMIT = 1.minutes
        /** Android stops at 50, counting the heading of each boat and the note that this is listening. */
        private const val MOST_UP = 40
        /** By then Android has put up what it took, and counts fewer posts a second. */
        private val CHECK_AFTER = 2.seconds

        fun intent(context: Context) = Intent(context, AlertService::class.java)
        /** Stops one alert on this phone, by its tag, and the priority it had and when it went up as someone saw it. */
        fun stopping(context: Context, tag: String, priority: UrgentLevel, since: Long): Intent =
            // Android tells intents apart by their data and not by their extras.
            intent(context).setAction(STOP).setData(Uri.fromParts("alert", tag, "${priority.name} $since")).putExtra(TAG, tag).putExtra(PRIORITY, priority.ordinal).putExtra(SINCE, since)
        fun tagOf(session: Session, notification: BoatNotification) = "${session.id} ${notification.key}"
        private fun lostTag(session: Session) = "${session.id} lost"
    }
}
