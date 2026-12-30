// Generated from design/tokens.json by scripts/tokens.mjs. Change it there.
package io.openwaters.signalk.core

/** Colors as 0xRRGGBB. */
data class Palette(
    val page: Int,
    val card: Int,
    val foreground: Int,
    val mutedForeground: Int,
    val border: Int,
    val muted: Int,
    val primary: Int,
    val primaryForeground: Int,
    val destructive: Int,
    val destructiveForeground: Int,
    val warning: Int,
    val fillAlarm: Int,
    val fillAlarmForeground: Int,
    val fillWarning: Int,
    val fillWarningForeground: Int,
    val fillAlert: Int,
    val fillAlertForeground: Int,
    val logoInk: Int,
    val logoSail: Int,
) {
    companion object {
        val light = Palette(
            page = 0xF2F4F7,
            card = 0xFFFFFF,
            foreground = 0x15191F,
            mutedForeground = 0x626B78,
            border = 0xE6E9EE,
            muted = 0xE8EBF0,
            primary = 0x003399,
            primaryForeground = 0xFFFFFF,
            destructive = 0xC2331F,
            destructiveForeground = 0xFFFFFF,
            warning = 0x9A5A00,
            fillAlarm = 0xC2331F,
            fillAlarmForeground = 0xFFFFFF,
            fillWarning = 0xF2B544,
            fillWarningForeground = 0x2B1A00,
            fillAlert = 0x003399,
            fillAlertForeground = 0xFFFFFF,
            logoInk = 0x003399,
            logoSail = 0xFFCC00,
        )

        val dark = Palette(
            page = 0x0E1216,
            card = 0x1A2026,
            foreground = 0xF1F4F7,
            mutedForeground = 0x98A3B0,
            border = 0x2A323A,
            muted = 0x272F37,
            primary = 0x86A8FF,
            primaryForeground = 0x00163F,
            destructive = 0xFF8A75,
            destructiveForeground = 0x3A0800,
            warning = 0xF2B544,
            fillAlarm = 0xC2331F,
            fillAlarmForeground = 0xFFFFFF,
            fillWarning = 0xF2B544,
            fillWarningForeground = 0x2B1A00,
            fillAlert = 0x2A4BCC,
            fillAlertForeground = 0xFFFFFF,
            logoInk = 0x2A4BCC,
            logoSail = 0xD1AD45,
        )

        val night = Palette(
            page = 0x090000,
            card = 0x170403,
            foreground = 0xDE5A45,
            mutedForeground = 0xA23F30,
            border = 0x2E0B08,
            muted = 0x2A0907,
            primary = 0xC9412D,
            primaryForeground = 0x140000,
            destructive = 0xF0705A,
            destructiveForeground = 0x140000,
            warning = 0xD98A4A,
            fillAlarm = 0xF0705A,
            fillAlarmForeground = 0x140000,
            fillWarning = 0xD98A4A,
            fillWarningForeground = 0x140000,
            fillAlert = 0xD14C38,
            fillAlertForeground = 0x140000,
            logoInk = 0xDE5A45,
            logoSail = 0xA23F30,
        )
    }
}

object Radius {
    const val control = 12
    const val card = 18
}
