package io.openwaters.signalk.server

/** Has Signal K use a plugin for history, by the plugin's own ID. The server says which one is in use with an event, which [Session.housekeeping] has. */
suspend fun Session.chooseHistoryProvider(id: String) {
    ask { it("/signalk/v2/api/history/_providers/_default/${part(id)}", null, "POST") }
}
