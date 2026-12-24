package io.openwaters.signalk.server

import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.Delta
import io.openwaters.signalk.core.DisplayUnits
import io.openwaters.signalk.core.Meta
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** Your own boat's data: the server's whole tree, and the changes since. */
internal class Feed {
    var data = BoatData()
        private set

    /**
     * Each path's metadata as the stream sends it, with display units for whoever is signed in. The server sends it once
     * per connection, so it is kept while no page reads the data.
     */
    private val meta = mutableMapOf<String, Meta>()

    /** Changes that aren't in [data] yet. Applying many at once costs the same as one. */
    private val waiting = mutableListOf<Delta.Update>()
    val hasWaiting get() = waiting.isNotEmpty()

    /** The sets of fields that left out some we had and were asked about, by path, until something changes there. */
    private val askedAbout = mutableMapOf<String, MutableSet<Set<String>>>()
    /** How often each path's metadata has changed, so an answer that was overtaken can be told. */
    private val changes = mutableMapOf<String, Int>()
    private var partUnits = emptyMap<String, DisplayUnits>()

    /** What has come while the tree is being read, which can be older than it. */
    private var since: MutableList<Delta.Update>? = null

    /** A new connection is sent each path's metadata again. */
    fun forgetMeta() {
        meta.clear()
        askedAbout.clear()
    }

    fun metaChanges(path: String) = changes[path] ?: 0

    /**
     * Adds what an update says, and names the paths it left something out for. The server leaves a field out both when it
     * was cleared and when it stayed the same, so only asking again tells which.
     */
    fun keepMeta(delta: Delta): List<String> {
        val unclear = mutableListOf<String>()
        for (update in delta.updates) for ((path, fields) in update.meta) {
            val known = meta[path]
            val all = Meta(JsonObject(known?.fields.orEmpty() + fields))
            if (all != known) {
                meta[path] = all
                changes.merge(path, 1, Int::plus)
                askedAbout.remove(path)
            }
            if (!fields.keys.containsAll(known?.fields.orEmpty().keys) && askedAbout.getOrPut(path) { mutableSetOf() }.add(fields.keys.toSet())) unclear += path
        }
        return unclear
    }

    /** Takes all the server has for a path, in place of what was here. */
    fun setMeta(path: String, all: Meta) {
        if (meta.put(path, all) != all) changes.merge(path, 1, Int::plus)
        data = data.withMeta(path, all)
    }

    fun prefer(units: Map<String, DisplayUnits>) {
        partUnits = units
        data = data.prefer(units)
    }

    fun add(delta: Delta) {
        waiting += delta.updates
        since?.addAll(delta.updates)
    }

    /** Whether anything changed. */
    fun apply(now: Long): Boolean {
        val next = data.apply(Delta(null, waiting.toList()), now, meta = meta)
        waiting.clear()
        return (next !== data).also { data = next }
    }

    fun startLoading() {
        since = mutableListOf()
    }

    /** Without a tree to come, there is nothing to keep every change for. */
    fun stopLoading() {
        since = null
    }

    val isLoading get() = since != null

    /** Starts over from the server's whole tree, then makes the changes that came meanwhile again. */
    fun load(tree: JsonElement, now: Long) {
        // The tree's own display units can be those of whoever asked the server first.
        val units = meta.mapNotNull { (path, meta) -> meta.fields["displayUnits"]?.let { units ->
            path to JsonObject(mapOf("displayUnits" to units))
        } }
        val updates = listOf(Delta.Update("", null, emptyList(), units)) + since.orEmpty()
        data = BoatData.from(tree).prefer(partUnits).apply(Delta(null, updates), now, meta = meta)
        waiting.clear()
        since = null
    }
}
