package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement

/** One of the boat's sets of units, such as Nautical (Metric). Its [id] is such as `nautical-metric`. */
data class UnitPreset(val id: String, val name: String) {
    companion object {
        /** The kinds of value that tell presets apart at a glance. */
        private val SAMPLED = listOf("speed", "depth", "temperature", "pressure")

        /** The server's own, then those an admin made. One made with the ID of the server's own takes its place there. */
        fun all(list: JsonElement?): List<UnitPreset> {
            fun read(kind: String) = list[kind].array.mapNotNull { one -> one["name"].string?.let { UnitPreset(it, one["displayName"].string ?: it) } }
            val made = read("custom")
            return read("builtIn").filter { one -> made.none { it.id == one.id } } + made
        }

        /** A preset's units for a few kinds of value, such as "kn · m · °C · mbar". */
        fun sample(preset: JsonElement, definitions: JsonElement?): String = SAMPLED.mapNotNull { category ->
            val units = preset["categories"][category]
            units["symbol"].string ?: units["targetUnit"].string?.let { target ->
                units["baseUnit"].string?.let { definitions[it]["conversions"][target]["symbol"].string ?: target }
            }
        }.filter { it.isNotEmpty() }.joinToString(" · ")
    }
}

/** The units someone sees and what they may choose. With security off there are no people, so there is only the boat's preset. */
data class UnitChoice(
    val presets: List<UnitPreset>,
    /** The preset for everyone who hasn't chosen their own. An ID. */
    val boat: String?,
    /** The preset someone chose for themselves. An ID. */
    val own: String?,
    val canChooseOwn: Boolean,
    val canSetBoat: Boolean,
    /** The name of the preset the boat uses, for when no ID goes with it. */
    private val activeName: String?,
) {
    val canChange get() = canChooseOwn || canSetBoat

    /** The boat's units by name. */
    val boatName get() = boat?.let(::nameOf) ?: activeName

    /** The units someone sees, by name. */
    val currentName get() = own?.let(::nameOf) ?: boatName

    /** Whether an admin has units that not everyone gets. */
    val canShareOwn get() = canChooseOwn && canSetBoat && own != null && own != boat

    fun nameOf(id: String) = presets.find { it.id == id }?.name ?: id

    companion object {
        /** What the server goes by when the boat has no preset. */
        private const val STANDARD = "nautical-metric"

        /** Only these have a choice of their own that the server keeps. */
        fun canChooseOwn(access: Access) = !access.isOpen && !access.canSignIn && access.canWrite

        /**
         * @param active the preset the boat uses, which anyone can read. It has the preset's name and not its ID.
         * @param config the boat's setting, which only an admin can read.
         * @param own what the server keeps for whoever is signed in.
         */
        fun of(list: JsonElement?, active: JsonElement?, config: JsonElement?, own: JsonElement?, access: Access): UnitChoice {
            val presets = UnitPreset.all(list)
            val activeName = active["name"].string
            val canChooseOwn = canChooseOwn(access)
            return UnitChoice(
                presets,
                boat = config["activePreset"].string ?: presets.find { it.name == activeName }?.id ?: STANDARD.takeIf { access.isAdmin },
                // The server goes by the boat's when the one someone chose has been deleted.
                own = own["activePreset"].string?.takeIf { chosen -> canChooseOwn && presets.any { it.id == chosen } },
                canChooseOwn = canChooseOwn, canSetBoat = access.isAdmin, activeName = activeName,
            )
        }
    }
}
