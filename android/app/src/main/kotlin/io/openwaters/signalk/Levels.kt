package io.openwaters.signalk

import androidx.annotation.DrawableRes
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

val UrgentLevel.label
    get() = when (this) {
        UrgentLevel.ALERT -> "Alert"
        UrgentLevel.WARN -> "Warning"
        UrgentLevel.ALARM -> "Alarm"
        UrgentLevel.EMERGENCY -> "Emergency"
    }

/** Each level has its own shape as well as a color, so they can be told apart at night and without color. */
@get:DrawableRes
val UrgentLevel.icon
    get() = when (this) {
        UrgentLevel.ALERT -> R.drawable.ic_info
        UrgentLevel.WARN -> R.drawable.ic_warning
        UrgentLevel.ALARM -> R.drawable.ic_alarm
        UrgentLevel.EMERGENCY -> R.drawable.ic_emergency
    }

val UrgentLevel.color: Color
    @Composable get() = when (this) {
        UrgentLevel.ALERT -> MaterialTheme.colorScheme.primary
        UrgentLevel.WARN -> MaterialTheme.warning
        UrgentLevel.ALARM, UrgentLevel.EMERGENCY -> MaterialTheme.colorScheme.error
    }

@Composable
fun LevelIcon(level: UrgentLevel, isQuiet: Boolean = false) =
    Icon(painterResource(level.icon), level.label, if (isQuiet) Modifier.alpha(0.6f) else Modifier, tint = level.color)

/** How long ago a time was, in words, or null when it isn't a time. */
fun ago(timestamp: String?, now: Long): String? = try {
    timestamp?.let { BoatData.ago((now.toDouble() - OffsetDateTime.parse(it).toInstant().toEpochMilli()).coerceAtLeast(0.0) / 1000) }
} catch (_: DateTimeParseException) {
    null
} catch (_: ArithmeticException) { // A year too far away for milliseconds.
    null
}

/** Its level and where it stands: "Warning · 2 min ago", "Alarm · silenced", "Warning · acknowledged 5 min ago". */
fun BoatNotification.standing(now: Long) = when {
    isAcknowledged -> listOfNotNull("${level.label} · acknowledged", ago(acknowledgedAt, now)).joinToString(" ")
    // Signal K never lets an emergency be silenced, whatever an instrument's own status says.
    isSilenced && level != UrgentLevel.EMERGENCY -> "${level.label} · silenced"
    else -> listOfNotNull(level.label, ago(createdAt ?: timestamp, now)).joinToString(" · ")
}
