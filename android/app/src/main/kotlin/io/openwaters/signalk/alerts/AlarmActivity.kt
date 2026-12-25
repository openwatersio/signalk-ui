package io.openwaters.signalk.alerts

import android.app.KeyguardManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.getSystemService
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import io.openwaters.signalk.MainActivity
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.R
import io.openwaters.signalk.SignalKApp
import io.openwaters.signalk.SignalKTheme
import io.openwaters.signalk.core.Attention
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.SilenceButton
import io.openwaters.signalk.pages.label
import io.openwaters.signalk.pages.rememberAnswering
import io.openwaters.signalk.server.Answer
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** An emergency, or an alarm nobody answered, over the lock screen. It shows what is wrong and nothing else of the boat, since anyone can see it. */
class AlarmActivity : ComponentActivity() {
    /** How urgent it is on the screen now, which can be behind the boat for a moment. */
    private var seen: UrgentLevel? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Android can bring the screen back without what it was about, after the app was updated.
        val tag = intent.getStringExtra(TAG) ?: return finish()
        val session = (application as SignalKApp).servers.all.value.find { it.id == intent.getStringExtra(SERVER) }
        if (session != null) lifecycleScope.launch {
            // Silencing an alarm takes it down too.
            session.state.first { state -> state.notifications.ordered.none {
                AlertService.tagOf(session, it) == tag && state.attempt(it, System.currentTimeMillis()).attention == Attention.REACHING_OUT
            } }
            finish()
        }
        // Another raised in its place comes up by itself, and only its own can stop its sound.
        lifecycleScope.launch {
            AlertService.up.first { it[tag]?.since != intent.getLongExtra(SINCE, 0) }
            finish()
        }
        setContent {
            val up by AlertService.up.collectAsStateWithLifecycle()
            // The screen stays open while the words change, such as a distance, or while an alarm becomes an emergency.
            val said = up[tag]
            val priority = said?.priority ?: UrgentLevel.entries[intent.getIntExtra(PRIORITY, 0)]
            SideEffect { seen = priority }
            // Whoever it wakes at night should still be able to see outside.
            SignalKTheme(Look.NIGHT) {
                Surface(Modifier.fillMaxSize()) {
                    Column(
                        Modifier.safeDrawingPadding().padding(horizontal = 32.dp, vertical = 16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        // Only the words scroll, so what stops the sound is always in reach.
                        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                            Column(
                                Modifier.verticalScroll(rememberScrollState()),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(16.dp),
                            ) {
                                Icon(painterResource(said?.icon ?: intent.getIntExtra(ICON, R.drawable.ic_emergency)), null, Modifier.size(72.dp), tint = MaterialTheme.colorScheme.error)
                                Text(said?.title ?: intent.getStringExtra(TITLE).orEmpty(), style = MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center)
                                Text(said?.text ?: intent.getStringExtra(TEXT).orEmpty(), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                            }
                        }
                        var canSilence = false
                        val (one, answers) = session?.let { answersOn(it, tag) } ?: (null to emptyList())
                        if (session != null && one != null) {
                            val answering = rememberAnswering(session)
                            answering.problem(answers)?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
                            canSilence = Answer.SILENCE in answers && !answering.hasFailed
                            if (Answer.ACKNOWLEDGE in answers) MainButton(Answer.ACKNOWLEDGE.label, { answering.send(one, Answer.ACKNOWLEDGE) }, answering.sending == Answer.ACKNOWLEDGE, enabled = answering.sending == null)
                            if (Answer.SILENCE in answers) SilenceButton({ answering.send(one, Answer.SILENCE) }, isBusy = answering.sending != null)
                            FilledTonalButton({ open(priority) }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Open") }
                        } else MainButton("Open", { open(priority) })
                        // Only when it's needed, since Silence stops the sound too. This one works without the boat. The volume key still quiets this phone alone.
                        if (!canSilence) TextButton({ quiet(priority) }, Modifier.fillMaxWidth()) { Text("Stop the sound here") }
                    }
                }
            }
        }
    }

    /** The one this shows and what whoever holds the phone may say to it, or nothing when they may not answer. */
    @Composable
    private fun answersOn(session: Session, tag: String): Pair<BoatNotification, List<Answer>>? {
        val state by session.state.collectAsStateWithLifecycle()
        val one = state.notifications.ordered.find { AlertService.tagOf(session, it) == tag } ?: return null
        return (one to state.answersTo(one)).takeIf { it.second.isNotEmpty() }
    }

    /**
     * Android stops the sound at this key by itself, but new words or a turn after another alarm would start it over. The answers
     * stay on the screen.
     */
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode != KeyEvent.KEYCODE_VOLUME_DOWN) return super.onKeyDown(keyCode, event)
        if (event.repeatCount == 0) seen?.let(::stopHere)
        return true
    }

    /** Another one takes the place of the one it shows. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        recreate()
    }

    private fun open(seen: UrgentLevel) {
        quiet(seen)
        startActivity(MainActivity.notificationsOf(this, intent.getStringExtra(SERVER).orEmpty(), intent.getStringExtra(TAG)?.substringAfter(' ')))
        getSystemService<KeyguardManager>()?.requestDismissKeyguard(this, null)
    }

    /**
     * Only this phone goes quiet. The boat's alarm goes on until someone answers it.
     *
     * @param seen how urgent it was on the screen, since one that got worse since then goes on.
     */
    private fun stopHere(seen: UrgentLevel) {
        startService(AlertService.stopping(this, intent.getStringExtra(TAG).orEmpty(), seen, intent.getLongExtra(SINCE, 0)))
    }

    private fun quiet(seen: UrgentLevel) {
        stopHere(seen)
        finish()
    }

    companion object {
        private const val TAG = "tag"
        private const val PRIORITY = "priority"
        private const val SINCE = "since"
        private const val SERVER = "server"
        private const val TITLE = "title"
        private const val TEXT = "text"
        private const val ICON = "icon"

        fun over(context: Context, tag: String, priority: UrgentLevel, since: Long, session: Session?, title: String, text: String, icon: Int): PendingIntent = PendingIntent.getActivity(
            context, tag.hashCode(),
            Intent(context, AlarmActivity::class.java).putExtra(TAG, tag).putExtra(PRIORITY, priority.ordinal).putExtra(SINCE, since).putExtra(SERVER, session?.id).putExtra(TITLE, title).putExtra(TEXT, text).putExtra(ICON, icon),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
