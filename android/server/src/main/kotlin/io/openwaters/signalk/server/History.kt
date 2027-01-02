package io.openwaters.signalk.server

import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string

/** Has Signal K use a plugin for history, by the plugin's own ID. The server says which one is in use with an event, which [Session.housekeeping] has. */
suspend fun Session.chooseHistoryProvider(id: String) {
    val answer = ask { it("/signalk/v2/api/history/_providers/_default/${part(id)}", null, "POST") }
    // Something else can answer in the server's place, such as a proxy with a page of its own.
    if (answer["state"].string != "COMPLETED") throw ServerError(200, "Signal K answered with something else.")
}
