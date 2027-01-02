package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlin.math.max

/** What a photo shows, or what it is like around the boat, by part. A part the boat doesn't know is missing. */
data class Scene(val parts: Map<String, String> = emptyMap()) {
    val light get() = parts["light"]

    /** How well a photo of this scene fits what it is like outside. Only what the boat knows is counted. */
    internal fun fits(outside: Scene) = outside.parts.entries.sumOf { (part, wanted) ->
        val weight = WEIGHTS[part] ?: 0.0
        val shown = parts[part]
        if (shown == wanted) weight else if (NEAR[part].orEmpty().any { shown in it && wanted in it }) weight / 2 else 0.0
    }

    companion object {
        /** How much each part counts. The sky and the light are what a glance out of the hatch shows. */
        private val WEIGHTS = mapOf("sky" to 4.0, "light" to 4.0, "sea" to 2.0, "activity" to 2.0, "setting" to 1.0, "moon" to 1.0)
        /** What is close enough to pass for one another, for half the credit. */
        private val NEAR = mapOf(
            "sky" to listOf(setOf("clear", "cloud"), setOf("cloud", "overcast"), setOf("overcast", "fog"), setOf("overcast", "rain"), setOf("rain", "storm")),
            "light" to listOf(setOf("dawn", "golden"), setOf("golden", "dusk"), setOf("dawn", "dusk"), setOf("dusk", "night")),
            "sea" to listOf(setOf("glassy", "calm"), setOf("calm", "breezy"), setOf("breezy", "heavy")),
            "activity" to listOf(setOf("anchored", "docked"), setOf("sailing", "motoring")),
            "setting" to listOf(setOf("ocean", "coast"), setOf("coast", "harbor"), setOf("coast", "tropical"), setOf("coast", "highlatitude")),
        )
        private val LIGHTS = mapOf("dawn" to "dawn", "sunrise" to "golden", "day" to "day", "sunset" to "golden", "dusk" to "dusk", "night" to "night")
        private val ACTIVITIES = mapOf("anchored" to "anchored", "moored" to "docked", "sailing" to "sailing", "motoring" to "motoring")
        /** Below this a low is close or overhead. Standard pressure is 101,325 Pa. */
        private const val LOW_PA = 100_500.0
        /** A near gale, force 7, in meters a second. */
        private const val STRONG_WIND = 13.9
        /** How far ahead foul weather already sets the scene. */
        private const val AHEAD_MS = 12 * 3_600_000L
        private const val HOUR_MS = 3_600_000L

        internal fun from(json: JsonElement?) = Scene(WEIGHTS.keys.mapNotNull { part -> json[part].string?.let { part to it } }.toMap())

        /**
         * What it is like outside, as far as the boat's data tells it.
         *
         * @param environment the boat's `environment` data.
         * @param state its `navigation.state`.
         * @param forecast where the boat is, from the server's weather API.
         * @param warnings the same.
         * @param now in milliseconds.
         */
        fun of(environment: JsonElement?, state: JsonElement?, forecast: JsonElement?, warnings: JsonElement?, now: Long): Scene {
            fun value(vararg path: String) = path.fold(environment) { at, part -> at[part] }["value"]
            val sun = value("sun").string
            val light = if (sun != null) LIGHTS[sun] else value("mode").string?.takeIf { it == "day" || it == "night" }
            // A forecast among the boat's own data is for where it is now.
            val published = environment["forecast"]?.let { outlook ->
                fun part(vararg path: String) = path.fold<String, JsonElement?>(outlook) { at, part -> at[part] }["value"]
                Forecast(now, sky(
                    "${part("weather").string.orEmpty()} ${part("description").string.orEmpty()}", part("pressure").number,
                    part("wind", "speed").number, part("wind", "gust").number, cover = null,
                ))
            }
            val waves = value("water", "waveSignificantHeight").number
            val wind = value("wind", "speedTrue").number ?: value("wind", "speedOverGround").number ?: value("wind", "speedApparent").number
            val water = value("water", "temperature").number
            val moon = value("moon", "fraction").number
            val parts = mapOf(
                "sky" to sky(listOfNotNull(published) + forecast.array.mapNotNull(::step), warnings.array, value("outside", "pressure").number, now),
                "light" to light,
                "sea" to when {
                    waves != null -> if (waves < 0.1) "glassy" else if (waves < 0.5) "calm" else if (waves < 2) "breezy" else "heavy"
                    // Without waves, the wind that raises them: under 3 knots, under a moderate breeze, under a near gale.
                    wind != null -> if (wind < 1.5) "glassy" else if (wind < 5.5) "calm" else if (wind < STRONG_WIND) "breezy" else "heavy"
                    else -> null
                },
                "activity" to ACTIVITIES[state.string?.lowercase(Locale.ROOT)],
                // Warm water is the tropics and cold water the high latitudes, wherever on the chart the boat is.
                "setting" to if (water == null) null else if (water >= 297) "tropical" else if (water <= 283) "highlatitude" else null,
                "moon" to if (light != "night" || moon == null) null else if (moon >= 0.9) "full" else if (moon <= 0.15) "stars" else "none",
            )
            return Scene(parts.mapNotNull { (part, known) -> known?.let { part to it } }.toMap())
        }

        /** One hour of a forecast. */
        private class Forecast(val at: Long, val sky: String?)

        /** The worst weather wins: a clear hour now doesn't hide the squall due this afternoon. */
        private fun sky(forecast: List<Forecast>, warnings: List<JsonElement>, pressure: Double?, now: Long): String? {
            fun isSoon(from: Long, to: Long) = from <= now + AHEAD_MS && to >= now
            // A warning that doesn't say when it ends counts for the moment it starts. A time that can't be read is never soon.
            if (warnings.any {
                    val from = timeOf(it["startTime"].string)
                    val to = timeOf((it["endTime"].takeUnless { end -> end is JsonNull } ?: it["startTime"]).string)
                    from != null && to != null && isSoon(from, to)
                }) return "storm"
            val coming = forecast.filter { isSoon(it.at, it.at + HOUR_MS) }.map { it.sky }
            listOf("storm", "rain", "fog").find { it in coming }?.let { return it }
            if (pressure != null && pressure < LOW_PA) return "storm"
            // Fair weather is taken from the first step alone, which is the sky now.
            return forecast.firstNotNullOfOrNull { it.sky }
        }

        private fun step(json: JsonElement): Forecast? {
            val outside = json["outside"]
            return Forecast(
                timeOf(json["date"].string) ?: return null,
                sky(
                    "${json["description"].string.orEmpty()} ${outside["precipitationType"].string.orEmpty()}", outside["pressure"].number,
                    json["wind"]["speedTrue"].number, json["wind"]["gust"].number, outside["cloudCover"].number,
                ),
            )
        }

        private val STORM = Regex("""\b(thunder|squall|tornado)""")
        private val RAIN = Regex("""\b(rain|drizzle|snow|ice|sleet|shower)""")
        private val FOG = Regex("""\b(fog|mist|haze)""")
        private val OVERCAST = Regex("""\bovercast""")
        private val CLOUD = Regex("""\bcloud""")
        private val CLEAR = Regex("""\b(clear|sun)""")

        private fun sky(text: String, pressure: Double?, wind: Double?, gust: Double?, cover: Double?): String? {
            val words = text.lowercase(Locale.ROOT)
            return when {
                STORM in words || max(wind ?: 0.0, gust ?: 0.0) >= STRONG_WIND || pressure != null && pressure < LOW_PA -> "storm"
                RAIN in words -> "rain"
                FOG in words -> "fog"
                OVERCAST in words || cover != null && cover > 0.85 -> "overcast"
                CLOUD in words || cover != null && cover > 0.3 -> "cloud"
                CLEAR in words || cover != null -> "clear"
                else -> null
            }
        }

        private operator fun Regex.contains(words: String) = containsMatchIn(words)
    }
}

/** A photo that can be behind Home. The boat gets them from Pexels. */
data class Photo(
    val id: Long,
    val scene: Scene,
    /** From 0 for black to 1 for white. */
    val brightness: Double,
    /** Its average color, such as "#5C5045", for until it has come. */
    val color: String,
    val by: String,
    /** Its page on Pexels, where it has one on the web. The boat says where, and another kind of address could do something else, such as start a call. */
    val page: String?,
    /** The boat already has it, so it shows without the internet. */
    val isKept: Boolean,
) {
    /** Where the boat has the photo itself. */
    val path get() = "$LIST/$id.jpg"
    /** Where it has a small copy, for a list of them. */
    val smallPath get() = "$LIST/$id.small.jpg"

    /**
     * How much black to lay over it, from 0 to 1. After dark a photo of a bright day would light up the cabin. A boat that
     * doesn't say how light it is leaves that to the look.
     */
    fun dim(light: String?, look: Look): Double {
        val isDark = if (light != null) light in setOf("night", "dusk", "dawn") else look != Look.LIGHT
        return if (isDark && brightness > 0) max(0.0, 1 - NIGHT_LIMIT / brightness) else 0.0
    }

    /** A steady shuffle, so photos that fit equally well don't come in the order they were found. */
    internal val shuffled get() = (id * 2_654_435_761L) and 0xFFFFFFFFL

    companion object {
        /** Where the boat lists them all. */
        const val LIST = "/signalk-ui/backgrounds"
        /** As bright as a photo may be after dark, as a share of full white. */
        internal const val NIGHT_LIMIT = 0.2

        internal fun from(json: JsonElement): Photo? = Photo(
            json["id"].whole ?: return null, Scene.from(json), json["brightness"].number ?: return null, json["color"].string ?: "#000000",
            json["by"].string.orEmpty(), json["url"].string?.takeIf { it.startsWith("https://") }, json["kept"].bool == true,
        )
    }
}

private val JsonElement?.whole get() = number?.takeIf { it % 1 == 0.0 }?.toLong()

/** A kind of scene that the photos can be narrowed down to. */
enum class PhotoKind(val label: String, private val isShownIn: (Map<String, String>) -> Boolean) {
    ALL("All", { true }),
    FAIR("Fair", { it["light"] == "day" && it["sky"] in setOf("clear", "cloud") }),
    LOW("Sunrise and sunset", { it["light"] in setOf("golden", "dawn") }),
    NIGHT("Night", { it["light"] in setOf("night", "dusk") }),
    FOUL("Foul weather", { it["sky"] in setOf("storm", "rain") || it["sea"] == "heavy" }),
    FOG("Fog", { it["sky"] == "fog" }),
    TROPICS("Tropics", { it["setting"] == "tropical" }),
    HIGH_LATITUDES("High latitudes", { it["setting"] == "highlatitude" }),
    UNDER_WAY("Under way", { it["activity"] in setOf("sailing", "motoring") }),
    AT_ANCHOR("At anchor", { it["activity"] in setOf("anchored", "docked") });

    fun has(photo: Photo) = isShownIn(photo.scene.parts)
}

/** What someone chose to have behind Home. */
sealed interface Background {
    /** A photo to suit the weather and the light. */
    data object Automatic : Background
    data object None : Background
    data class Chosen(val photo: Long) : Background

    /** What to save. */
    val json: JsonObject
        get() = when (this) {
            Automatic -> JsonObject(mapOf("kind" to JsonPrimitive("auto")))
            None -> JsonObject(mapOf("kind" to JsonPrimitive("none")))
            is Chosen -> JsonObject(mapOf("kind" to JsonPrimitive("photo"), "id" to JsonPrimitive(photo)))
        }

    companion object {
        /** What was saved. Anything else reads as no choice. */
        fun from(json: JsonElement?) = when (json["kind"].string) {
            "auto" -> Automatic
            "none" -> None
            "photo" -> json["id"].whole?.let(::Chosen)
            else -> null
        }
    }
}

/** The photos there are, and which of them couldn't be had. */
data class Photos(
    val all: List<Photo> = emptyList(),
    /** Photos the boat couldn't fetch, most likely because it is offline, and when the last of them failed. */
    private val missing: Set<Long> = emptySet(),
    private val failedAt: Long? = null,
    /** Photos left out though the boat can be reached, and until when. */
    private val left: Map<Long, Long> = emptyMap(),
) {
    /** @property isChosen someone picked it, so it stays until they pick another. */
    data class Shown(val photo: Photo, val isChosen: Boolean)

    /** The list again, such as to know which photos the boat has kept since. */
    fun with(all: List<Photo>) = copy(all = all)

    /**
     * The one to show: none, the one someone picked, or one to suit the scene outside. It is the same all day and another
     * tomorrow, and each skip moves on to the next. A picked photo that is gone gives way to one that suits the scene.
     */
    fun shown(choice: Background, scene: Scene, skipped: Int = 0, now: Long, zone: ZoneId = ZoneId.systemDefault()): Shown? {
        val isOffline = failedAt != null && now - failedAt < RETRY_MS
        val found = all.filterNot { now < (left[it.id] ?: now) || isOffline && it.id in missing }
        return shownOf(found, choice, scene, skipped, now, zone, canFetch = !isOffline)
    }

    /**
     * Leaves out a photo that wouldn't come.
     *
     * @param status what the boat answered, or none when nothing came. Only a photo the boat couldn't reach Pexels for says it
     *   is offline. Pexels no longer has one that isn't found, and one that came and can't be drawn is tried again later.
     */
    fun failed(id: Long, status: Int?, now: Long) = when (status) {
        404 -> copy(left = left + (id to Long.MAX_VALUE))
        200 -> copy(left = left + (id to now + RETRY_MS))
        else -> copy(missing = if (failedAt != null && now - failedAt < RETRY_MS) missing + id else setOf(id), failedAt = now)
    }

    companion object {
        /** How long the boat is taken to be offline after a photo fails. After it, every photo is tried again. */
        private const val RETRY_MS = 3_600_000L
        /** Photos this close to the best fit take turns with it, so a steady week isn't one photo. */
        private const val CLOSE = 1.5
        private const val DAY_MS = 86_400_000L

        /** The boat's list. A server without the plugin has none. */
        fun listed(json: JsonElement?): List<Photo> = json["photos"].array.mapNotNull(Photo::from)

        internal fun shownOf(photos: List<Photo>, choice: Background, scene: Scene, skipped: Int, now: Long, zone: ZoneId, canFetch: Boolean): Shown? {
            if (choice == Background.None) return null
            if (choice is Background.Chosen) photos.find { it.id == choice.photo }?.let { return Shown(it, isChosen = true) }
            val able = if (canFetch) photos else photos.filter { it.isKept }
            val dim = able.filter { it.brightness <= Photo.NIGHT_LIMIT }
            val fits = (if (scene.light == "night" && dim.isNotEmpty()) dim else able).associateWith { it.scene.fits(scene) }
            val best = fits.values.maxOrNull() ?: return null
            val turns = fits.filterValues { it >= best - CLOSE }.keys.sortedBy { it.shuffled }
            // A day by the device's clock, so the photo changes overnight wherever the boat is.
            val day = Math.floorDiv(now + zone.rules.getOffset(Instant.ofEpochMilli(now)).totalSeconds * 1000L, DAY_MS)
            return Shown(turns[Math.floorMod(day + skipped, turns.size)], isChosen = false)
        }
    }
}
