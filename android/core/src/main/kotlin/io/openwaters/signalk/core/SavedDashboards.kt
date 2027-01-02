package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.random.Random

/**
 * The list of dashboards as the server keeps it, and the changes someone can make to it. Settings this version doesn't know stay
 * as they were saved, so a dashboard arranged by a newer version of the web UI survives being renamed here. What can't be read as a
 * dashboard or as a thing on one goes, as it does when the web UI saves. The cases in test/contract/saved hold this to that.
 */
class SavedDashboards private constructor(
    /** There is always one, though what was saved can have none. */
    val pages: List<JsonObject>,
) {
    /**
     * What tells each dashboard apart, in order. One saved without an id, or with one another already has, is called by where
     * it is, as the web's addresses call it.
     */
    val ids: List<String> by lazy {
        // Every id that was saved is spoken for first, so one called by its place never takes another's own.
        val seen = mutableSetOf<String>()
        val own = pages.map { page -> text(page["id"])?.takeIf(seen::add) }
        own.mapIndexed { index, id ->
            id ?: run {
                val place = "page-${index + 1}"
                val made = if (index == 0 && FIRST !in seen) FIRST else (sequenceOf(place) + generateSequence(2) { it + 1 }.map { "$place-$it" }).first { it !in seen }
                made.also(seen::add)
            }
        }
    }

    /**
     * With its id written on each dashboard, so one is still known when they are moved around. The web UI does this as editing
     * starts, and it is no change by itself.
     */
    fun identified() = SavedDashboards(pages.zip(ids) { page, id -> JsonObject(page + ("id" to JsonPrimitive(id))) })

    fun nameAt(index: Int) = text(pages[index]["name"]) ?: defaultName(index)

    /** With an empty dashboard after the others. */
    fun adding(id: String = newId()): SavedDashboards {
        val taken = pages.indices.map(::nameAt)
        // The next number none is called by, so adding one after another was removed doesn't repeat a name.
        val name = generateSequence(pages.size + 1) { it + 1 }.map { "Dashboard $it" }.first { it !in taken }
        return SavedDashboards(
            pages + JsonObject(mapOf("id" to JsonPrimitive(id), "name" to JsonPrimitive(name), "spacing" to JsonPrimitive("tight"), "items" to JsonArray(emptyList()))),
        )
    }

    /** The last one left can't be taken away. */
    fun removing(index: Int) = if (pages.size > 1 && index in pages.indices) reordered(pages.indices - index) else this

    fun moving(from: Int, to: Int): SavedDashboards {
        if (from == to || from !in pages.indices || to !in pages.indices) return this
        return reordered(pages.indices.toMutableList().apply { add(to, removeAt(from)) })
    }

    /** An empty name goes back to the one it has by its place. */
    fun renaming(index: Int, name: String) = setting("name", index, name)

    /** @param icon one of [Dashboard.ICONS]. */
    fun settingIcon(index: Int, icon: String) = setting("icon", index, icon)

    private fun setting(key: String, index: Int, value: String): SavedDashboards {
        val page = pages.getOrNull(index) ?: return this
        val text = value.trim()
        val next = if (text.isEmpty()) page - key else page + (key to JsonPrimitive(text))
        return SavedDashboards(pages.toMutableList().also { it[index] = JsonObject(next) })
    }

    /**
     * Writes the name and icon a dashboard had by its place on any that is in another one, so moving it doesn't change what
     * it is called.
     */
    private fun reordered(order: List<Int>) = SavedDashboards(order.mapIndexed { index, was ->
        val page = pages[was]
        val id = page["id"]
        val hasHouse = id == null || id == JsonNull || id.string == "" || id.string == FIRST
        val hasIcon = text(page["icon"]) != null
        if (was == index || (text(page["name"]) != null && (was > 0 || hasIcon || !hasHouse))) page
        else JsonObject(page + ("name" to JsonPrimitive(nameAt(was))) + if (was == 0 && !hasIcon && hasHouse) mapOf("icon" to JsonPrimitive(FIRST)) else emptyMap())
    })

    override fun equals(other: Any?) = other is SavedDashboards && other.pages == pages
    override fun hashCode() = pages.hashCode()

    companion object {
        /** What the first dashboard is, until someone names it or gives it another icon. */
        internal const val FIRST = "home"
        private const val FIRST_NAME = "Home"

        fun of(pages: JsonElement): SavedDashboards {
            val read = Arrangement.dashboards(pages).map { (page, items) -> JsonObject((page as JsonObject) + ("items" to JsonArray(items))) }
            return SavedDashboards(read.ifEmpty { listOf(JsonObject(mapOf("items" to JsonArray(emptyList())))) })
        }

        /** What one is called until someone names it. */
        fun defaultName(index: Int) = if (index == 0) FIRST_NAME else "Dashboard ${index + 1}"

        fun newId() = Random.nextInt().toUInt().toString(16).padStart(8, '0')

        internal fun text(value: JsonElement?) = value.string?.trim()?.ifEmpty { null }
    }
}
