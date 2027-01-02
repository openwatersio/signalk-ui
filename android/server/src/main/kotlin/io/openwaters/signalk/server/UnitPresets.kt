package io.openwaters.signalk.server

import io.openwaters.signalk.core.UnitPresets
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import java.io.IOException
import java.net.URLEncoder
import java.util.WeakHashMap
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The presets an admin makes, changes and deletes. Only what a change left undone is kept: a page reads the rest.

private const val API = "/signalk/v1/unitpreferences"

/** Shown when a preset was saved or deleted, but open pages weren't told. */
private const val NOT_RESENT = "Pages already open may show the old units until they reload."
private const val STILL_NAMED = "If it was the default, choose another in Settings › Units."

private fun part(text: String) = URLEncoder.encode(text, "UTF-8").replace("+", "%20")

/**
 * One preset and what its page needs with it.
 *
 * @param preset nothing when the boat has no such preset.
 * @param list every preset, as the server lists them.
 * @param definitions the server's units, when they could be read.
 * @param boat the default, when it could be read.
 */
data class UnitPresetRead(val preset: JsonObject?, val list: JsonElement, val definitions: JsonElement?, val boat: String?) {
    fun isCustom(id: String) = list["custom"].array.any { it["name"].string == id }
}

/** What the last change to a preset left undone, until a later one puts it right. */
internal class UnitPresetNotes {
    /** Said while the boat's setting may still name a deleted preset. Only finding that it doesn't ends it. */
    var mayNameDeleted: String? = null
    val unfinished = MutableStateFlow<String?>(null)

    fun clear() {
        mayNameDeleted = null
        unfinished.value = null
    }
}

private val notes = WeakHashMap<Session, UnitPresetNotes>()
private val Session.presetNotes get() = synchronized(notes) { notes.getOrPut(this) { UnitPresetNotes() } }

/** What the last change to a preset left undone, for the pages about units to say. */
val Session.unitsWarning: StateFlow<String?> get() = presetNotes.unfinished.asStateFlow()

suspend fun Session.unitPreset(id: String) = ask { readPreset(it, id) }

internal suspend fun readPreset(ask: Ask, id: String): UnitPresetRead {
    suspend fun read(path: String) = try { ask(path, null, "GET") } catch (_: IOException) { null }
    val preset = try {
        ask("$API/presets/${part(id)}", null, "GET") as? JsonObject ?: throw ServerError(200, "Signal K answered with something else.")
    } catch (error: ServerError) {
        if (error.status != 404) throw error
        null
    }
    return UnitPresetRead(preset, presets(ask), read("$API/definitions"), read("$API/config")["activePreset"].string)
}

/**
 * Every preset, as the server lists them. A page from a proxy is no list, and would make every ID and name look free. So would a
 * list without the boat's own presets, which the server sends even when there are none.
 */
private suspend fun presets(ask: Ask) =
    ask("$API/presets", null, "GET").takeIf { it["builtIn"] is JsonArray && it["custom"] is JsonArray } ?: throw ServerError(200, "Signal K answered with something else.")

/** Every preset as the boat has them now, for a file that may take the place of one. */
suspend fun Session.unitPresetList(): JsonElement = ask { presets(it) }

/** The default as the boat has it now, for a question about what deleting a preset does. */
suspend fun Session.defaultUnits(): String? = ask { defaultNow(it) }

/** A page from a proxy is no answer, and would read as a boat with no default. */
internal suspend fun defaultNow(ask: Ask): String? {
    val config = ask("$API/config", null, "GET") as? JsonObject ?: throw ServerError(200, "Signal K answered with something else.")
    return config["activePreset"].string
}

/** Saves a change to a custom preset, which must still be there. */
suspend fun Session.saveChangedUnitPreset(id: String, preset: JsonObject) = changePresets { saveChangedPreset(it, presetNotes, id, preset) }

/** Saves a preset from a file under [id], in place of one that has it. */
suspend fun Session.saveUnitPreset(id: String, preset: JsonObject) = changePresets { savePreset(it, presetNotes, id, preset) }

/** Saves a preset as a new one, under an ID nothing has now. */
suspend fun Session.saveNewUnitPreset(preset: JsonObject) = changePresets { saveNewPreset(it, presetNotes, preset) }

/**
 * Deletes a custom preset. Anyone who chose it goes back to the boat's. If the boat used it, the boat goes back to the server's
 * own default, rather than keep naming a preset that's gone.
 */
suspend fun Session.deleteUnitPreset(id: String) = changePresets { deletePreset(it, presetNotes, id) }

/** Sets the preset for everyone who hasn't chosen their own. Changing it sends everyone their units, and there is a default again. */
suspend fun Session.setDefaultUnits(id: String) = withContext(NonCancellable) {
    // The change goes on when whoever asked has left the page, and so does what it puts right.
    setBoatUnits(id)
    presetNotes.clear()
}

/**
 * The change, what it left undone and reading the presets again all go on when whoever asked has left the page. Even a failed
 * change may have been stored, so they are read again either way. What each looks like can only be new once something was sent.
 */
private suspend fun Session.changePresets(change: suspend (Ask) -> String?) = ask { ask ->
    var wasSent = false
    try {
        presetNotes.unfinished.value = change { path, body, method ->
            if (method != "GET") wasSent = true
            ask(path, body, method)
        }
    } finally {
        loadUnits()
        if (wasSent) loadUnitSamples()
    }
}

/**
 * The list is read right before, since another admin may have made a preset since the form opened, and saving under its ID
 * would replace it. The server has no way to save only what isn't there yet (see docs/server-issues.md), so one made in
 * the moment between is still replaced.
 */
internal suspend fun saveNewPreset(ask: Ask, notes: UnitPresetNotes, preset: JsonObject): String? {
    val name = preset["name"].string.orEmpty()
    val list = presets(ask)
    if (UnitPresets.isTaken(name, null, list)) throw ServerError(409, UnitPresets.NAME_TAKEN)
    return savePreset(ask, notes, UnitPresets.id(name, UnitPresets.ids(list)), preset)
}

/**
 * The list is read right before, since another admin may have deleted the preset or given another one its new name since the
 * form opened. Saving then would make it again, or leave two with one name. As with a new one, the moment between is not
 * covered, and neither is what another admin changed in the preset itself (see docs/server-issues.md).
 */
internal suspend fun saveChangedPreset(ask: Ask, notes: UnitPresetNotes, id: String, preset: JsonObject): String? {
    val list = presets(ask)
    if (list["custom"].array.none { it["name"].string == id }) throw ServerError(404, "There’s no such preset")
    if (UnitPresets.isTaken(preset["name"].string.orEmpty(), id, list)) throw ServerError(409, UnitPresets.NAME_TAKEN)
    return savePreset(ask, notes, id, preset)
}

internal suspend fun savePreset(ask: Ask, notes: UnitPresetNotes, id: String, preset: JsonObject): String? {
    ask("$API/presets/custom/${part(id)}", preset, "PUT")
    return resend(ask, notes)
}

internal suspend fun deletePreset(ask: Ask, notes: UnitPresetNotes, id: String): String? {
    try {
        ask("$API/presets/custom/${part(id)}", null, "DELETE")
    } catch (error: ServerError) {
        // Already gone, as asked.
        if (error.status != 404) throw error
    }
    fun stillNamed(problem: String): String {
        notes.mayNameDeleted = "$problem $STILL_NAMED"
        return "${notes.mayNameDeleted} $NOT_RESENT"
    }
    val config = try {
        ask("$API/config", null, "GET") as? JsonObject ?: throw IOException()
    } catch (_: IOException) {
        return stillNamed("Couldn’t check the default units.")
    }
    if (config["activePreset"].string != id) return resend(ask, notes)
    // Changing the boat's setting sends everyone their units, as resending would.
    return try {
        ask("$API/config", JsonObject(config + ("activePreset" to JsonPrimitive(UnitPresets.STANDARD))), "PUT")
        notes.mayNameDeleted = null
        null
    } catch (_: IOException) {
        stillNamed("Couldn’t change the default units.")
    }
}

/**
 * Saving or deleting a preset doesn't tell open pages, which keep the units they were sent (see docs/server-issues.md). Saving
 * the boat's setting again makes the server send every page its units afresh, as the web UI does. The change is made either way,
 * so a failure here only means a warning.
 */
private suspend fun resend(ask: Ask, notes: UnitPresetNotes): String? {
    var wasSent = false
    return try {
        val config = ask("$API/config", null, "GET") as? JsonObject ?: throw IOException()
        ask("$API/config", config, "PUT")
        wasSent = true
        val active = config["activePreset"].string
        if (notes.mayNameDeleted != null && !active.isNullOrEmpty()) {
            val list = ask("$API/presets", null, "GET")
            if (UnitPresets.ids(list).none { it == active }) return notes.mayNameDeleted
        }
        notes.mayNameDeleted = null
        null
    } catch (_: IOException) {
        listOfNotNull(notes.mayNameDeleted, NOT_RESENT.takeIf { !wasSent }).joinToString(" ").ifEmpty { null }
    }
}
