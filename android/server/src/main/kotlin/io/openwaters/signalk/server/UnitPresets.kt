package io.openwaters.signalk.server

import io.openwaters.signalk.core.UnitPresets
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import java.io.IOException
import java.net.URLEncoder
import java.util.WeakHashMap
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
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
    return UnitPresetRead(preset, ask("$API/presets", null, "GET"), read("$API/definitions"), read("$API/config")["activePreset"].string)
}

/** Saves a custom preset, new or changed. Even a failed save may have been stored, so the list is read again either way. */
suspend fun Session.saveUnitPreset(id: String, preset: JsonObject) = changePresets { savePreset(it, presetNotes, id, preset) }

/**
 * Deletes a custom preset. Anyone who chose it goes back to the boat's. If the boat used it, the boat goes back to the server's
 * own default, rather than keep naming a preset that's gone.
 */
suspend fun Session.deleteUnitPreset(id: String) = changePresets { deletePreset(it, presetNotes, id) }

/** Sets the preset for everyone who hasn't chosen their own. Changing it sends everyone their units, and there is a default again. */
suspend fun Session.setDefaultUnits(id: String) {
    setBoatUnits(id)
    presetNotes.clear()
}

private suspend fun Session.changePresets(change: suspend (Ask) -> String?) {
    try {
        presetNotes.unfinished.value = ask(change)
    } finally {
        loadUnits()
        loadUnitSamples()
    }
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
 * Saving or deleting a preset doesn't tell open pages, which keep the units they were sent. Saving the boat's setting again makes
 * the server send every page its units afresh. The change is made either way, so a failure here only means a warning.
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
