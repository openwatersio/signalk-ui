package io.openwaters.signalk.alerts

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel

/** How loud an alert is, from least to most. Each is a channel, so Android's settings can change one alone. */
enum class AlertLevel(val label: String, private val description: String, private val importance: Int, val isAlarm: Boolean = false) {
    LISTED("Listed", "In the list, with no sound", NotificationManager.IMPORTANCE_LOW),
    SHOWN("Shown", "Warnings, with a soft sound", NotificationManager.IMPORTANCE_DEFAULT),
    ASKING("Asking", "Warnings that nobody answered", NotificationManager.IMPORTANCE_HIGH),
    SOUNDING("Sounding", "Alarms, at the alarm volume", NotificationManager.IMPORTANCE_HIGH, isAlarm = true),
    REACHING_OUT("Reaching out", "Emergencies, at the alarm volume until someone answers", NotificationManager.IMPORTANCE_HIGH, isAlarm = true);

    val channel get() = name.lowercase()

    companion object {
        const val LISTENING = "listening"

        /** Where a notification starts. An admin who takes its sound away says never to make one. */
        fun of(notification: BoatNotification) = when {
            !notification.hasSound || notification.isSilenced -> LISTED
            else -> when (notification.level) {
                UrgentLevel.ALERT -> LISTED
                UrgentLevel.WARN -> SHOWN
                UrgentLevel.ALARM -> SOUNDING
                UrgentLevel.EMERGENCY -> REACHING_OUT
            }
        }

        fun createChannels(context: Context) {
            val alarm = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            val asAlarm = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
            val levels = entries.map { level ->
                NotificationChannel(level.channel, level.label, level.importance).apply {
                    description = level.description
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                    if (level.isAlarm) {
                        setSound(alarm, asAlarm)
                        enableVibration(true)
                    }
                }
            }
            val listening = NotificationChannel(LISTENING, "Listening", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Shows that alerts are on, and which boats they come from"
                setShowBadge(false)
            }
            context.getSystemService(NotificationManager::class.java).createNotificationChannels(levels + listening)
        }
    }
}
