package io.openwaters.signalk.alerts

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import io.openwaters.signalk.core.Attention

/** How loud an alert is, from least to most. Each is a channel, so Android's settings can change one alone. */
enum class AlertLevel(val label: String, val description: String, private val importance: Int, val isAlarm: Boolean = false) {
    SHOWN("Shown", "Alerts and warnings, with a soft sound", NotificationManager.IMPORTANCE_DEFAULT),
    ASKING("Asking", "Warnings that nobody answered", NotificationManager.IMPORTANCE_HIGH),
    SOUNDING("Sounding", "Alarms, and warnings nobody answered for 5 minutes, at the alarm volume", NotificationManager.IMPORTANCE_HIGH, isAlarm = true),
    REACHING_OUT("Reaching out", "Emergencies, and alarms nobody answered, at the alarm volume until someone does", NotificationManager.IMPORTANCE_HIGH, isAlarm = true);

    val channel get() = name.lowercase()

    companion object {
        const val LISTENING = "listening"
        const val HEADING = "heading"

        /** Nothing for one that someone acknowledged, which disappears from every device. */
        fun of(attention: Attention) = when (attention) {
            Attention.LISTED -> null
            Attention.SHOWN -> SHOWN
            Attention.ASKING -> ASKING
            Attention.SOUNDING -> SOUNDING
            Attention.REACHING_OUT -> REACHING_OUT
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
            // Its own channel, so turning off one kind of alert leaves the headings of the others.
            val heading = NotificationChannel(HEADING, "Boats", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "The name of the boat above its alerts, without a sound"
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                setSound(null, null)
                setShowBadge(false)
            }
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannels(levels + listening + heading)
            // Early test builds made this one, and Android's settings go on listing it.
            manager.deleteNotificationChannel("listed")
        }
    }
}
