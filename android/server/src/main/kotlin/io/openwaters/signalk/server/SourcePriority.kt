package io.openwaters.signalk.server

import io.openwaters.signalk.core.SourceGroup
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

// Which source Signal K prefers when several report the same thing. Nothing is kept: a page reads it, and reads it again after
// a change.

private const val PRIORITIES = "/skServer/priorities"
private const val COURSE = "/signalk/v2/api/vessels/self/navigation/course/_config/apiOnly"

private fun other() = ServerError(200, "Signal K answered with something else.")

/** The order as the server keeps it, whole, since saving replaces all of it. */
suspend fun Session.priorities(): JsonObject = ask { it(PRIORITIES, null, "GET") as? JsonObject ?: throw other() }

/** The sources that report the same values now, with the saved order of those that have one. */
suspend fun Session.sourceGroups(): List<SourceGroup> = ask { SourceGroup.all(it("/skServer/reconciledGroups", null, "GET")) ?: throw other() }

/** The names people gave sources, by source. A boat without any has none to show, so a failure reads as none. */
suspend fun Session.sourceNames(): Map<String, String> = try {
    ask { ask -> ask("/skServer/sourceAliases", null, "GET").fields.mapNotNull { (source, name) -> name.string?.let { source to it } }.toMap() }
} catch (_: java.io.IOException) {
    emptyMap()
}

/** Takes effect right away. */
suspend fun Session.savePriorities(priorities: JsonElement) {
    ask { it(PRIORITIES, priorities, "PUT") }
}

/** Whether only apps can set the course, and not a chart plotter. Null from a server that has no such setting. */
suspend fun Session.ignoresInstrumentCourses(): Boolean? = ask { ask ->
    (ask("/skServer/settings", null, "GET")["courseApi"] as? JsonObject)?.let { it["apiOnly"].bool == true }
}

/** Ignoring them clears a course that an instrument set, right away. */
suspend fun Session.ignoreInstrumentCourses(ignores: Boolean) {
    ask { it(COURSE, null, if (ignores) "POST" else "DELETE") }
}
