package io.openwaters.signalk.core

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement

/** Where something is on a dashboard, in whole cells: its top left column and row, counted from 0, and its size. */
data class DashboardPlace(val column: Int, val row: Int, val width: Int, val height: Int) {
    internal fun overlaps(other: DashboardPlace) =
        column < other.column + other.width && other.column < column + width && row < other.row + other.height && other.row < row + height
}

/** The cells of a dashboard that fills the screen. One with more on it than fits has more rows, and scrolls. */
enum class DashboardGrid(val id: String, val columns: Int, val rows: Int) {
    /** One cell is the smallest widget. */
    WIDE("8x6", 8, 6),

    /** The same cells on a screen taller than it is wide. */
    UPRIGHT("6x8", 6, 8);

    companion object {
        /**
         * The grid for a window of this size, or none when it has no room for a whole dashboard and shows a list. The web goes
         * by the same sizes.
         */
        fun fitting(width: Float, height: Float): DashboardGrid? {
            val isWide = width > height && width >= 560
            return if (height < 480 || !isWide && width < 600) null else if (height > width) UPRIGHT else WIDE
        }
    }
}

/**
 * Where everything on a dashboard is, by the rules the web UI arranges it with, so a dashboard looks the same in both. The
 * cases in test/contract/saved hold both to the same answers. A dashboard saved by its template's name
 * has only what its list holds here, without the widgets the template finds on the boat.
 */
object Arrangement {
    /** The grid versions 0.3 and older of the web UI saved a `place` on. */
    private const val OLDER_COLUMNS = 24
    private const val OLDER_ROWS = 16

    /** The two sizes an icon had, in cells of the older grid. */
    private val OLDER_UNITS = listOf(4, 3)

    /** How many columns the apps that run share with something beside them. */
    private const val BESIDE = 6

    /** An app needs this much to be used. */
    private const val FRAME_MIN = 2

    /** Something that needs a place: the smallest it can be, and what it takes when nobody has said. */
    private data class Thing(
        val id: String, val place: DashboardPlace?, val min: Pair<Int, Int>, val units: Pair<Int, Int>,
        val isFrame: Boolean = false, val isFixed: Boolean = false,
    )

    /**
     * The place of each thing that shows on a dashboard, by its id.
     *
     * @param pages the dashboards saved as `pages` under `home`.
     * @param on which of them, counted from 0 among those that have a list of items.
     * @param installed decides which icons show: one whose app is gone has no place.
     */
    fun of(pages: JsonElement?, on: Int, installed: List<BoatApp>, grid: DashboardGrid): Map<String, DashboardPlace> {
        val items = dashboards(pages).getOrNull(on)?.second.orEmpty()
        val things = items.mapNotNull { thingOf(it, installed, grid) }
        return followed(things, items, installed, grid) ?: placesOf(things, grid)
    }

    /**
     * What is on each dashboard, as the web UI reads it. Everything has an id of its own, except an app's icon, which has
     * the app's and can be on each dashboard once. So an id counts once on a dashboard, and any other than an icon's counts
     * once on all of them.
     */
    internal fun dashboards(pages: JsonElement?): List<Pair<JsonElement, List<JsonElement>>> {
        val seen = mutableSetOf<String>()
        return pages.array.filter { it["items"] is JsonArray }.map { page ->
            val here = mutableSetOf<String>()
            page to page["items"].array.filter { item ->
                val id = item["id"].string ?: return@filter false
                val kind = item["type"].string ?: return@filter false
                if (id in here || (kind != "app" && id in seen)) return@filter false
                here += id
                if (kind != "app") seen += id
                true
            }
        }
    }

    /** A place as it was saved, or nothing when it isn't one. */
    private fun readPlace(value: JsonElement?, columns: Int): DashboardPlace? {
        val numbers = value.array.map { each -> each.number?.takeIf { it == floor(it) && abs(it) < 1e9 }?.toInt() ?: return null }
        if (numbers.size != 4) return null
        val (column, row, width, height) = numbers
        // Far more rows than anyone makes, so a mistake in storage can't make a dashboard that never ends.
        val isInside = column >= 0 && row >= 0 && column + width <= columns && row + height <= 1000
        return if (isInside && width > 0 && height > 0) DashboardPlace(column, row, width, height) else null
    }

    private fun placeIn(item: JsonElement, grid: DashboardGrid) = readPlace(item["places"][grid.id], grid.columns)

    private fun olderPlaceOf(item: JsonElement) = readPlace(item["place"], OLDER_COLUMNS)

    private fun thingOf(item: JsonElement, installed: List<BoatApp>, grid: DashboardGrid): Thing? {
        val id = item["id"].string!!
        val place = placeIn(item, grid)
        return when (item["type"].string) {
            "widget" -> {
                val widget = Widget(id, item)
                val sizes = WidgetFile.ALL[widget.kind]?.sizes ?: CellSize.entries
                val least = (sizes.minOfOrNull { it.columns } ?: 1) to (sizes.minOfOrNull { it.rows } ?: 1)
                Thing(id, place, least, widget.size.columns to widget.size.rows)
            }
            "frame" -> if (item["app"].string != null) Thing(id, place, FRAME_MIN to FRAME_MIN, 2 to 2, isFrame = true) else null
            "app" -> if (installed.any { it.id == id }) Thing(id, place, 1 to 1, 1 to 1, isFixed = true) else null
            else -> null
        }
    }

    /**
     * Places from the arrangement a grid follows. An upright screen with none of its own follows the wide one. On a wide one
     * a `place` is newer than any `places`, since saving those takes it away and only an older version writes it again.
     * Nothing when there is nothing to follow.
     */
    private fun followed(things: List<Thing>, items: List<JsonElement>, installed: List<BoatApp>, grid: DashboardGrid): Map<String, DashboardPlace>? {
        if (grid != DashboardGrid.WIDE) {
            val isPlaced = items.any { placeIn(it, DashboardGrid.WIDE) != null || olderPlaceOf(it) != null }
            if (things.any { it.place != null } || !isPlaced) return null
            val wideThings = items.mapNotNull { thingOf(it, installed, DashboardGrid.WIDE) }
            val wide = followed(wideThings, items, installed, DashboardGrid.WIDE) ?: placesOf(wideThings, DashboardGrid.WIDE)
            return turned(things.map { it.copy(place = wide.getValue(it.id)) })
        }
        val older = items.associate { it["id"].string!! to olderPlaceOf(it) }
        val moved = things.mapNotNull { thing -> older[thing.id]?.let { thing.copy(place = it) } }
        if (moved.isEmpty()) return null
        val converted = fromOlder(moved)
        // Something that didn't show while the rest was arranged comes back where it was, if that is still empty.
        val current = things.mapNotNull { thing -> thing.place.takeIf { thing.id !in converted } }
        return placesOf(things.map { thing ->
            val place = converted[thing.id] ?: return@map thing
            thing.copy(place = place.takeIf { current.none(it::overlaps) })
        }, grid)
    }

    private fun inReadingOrder(things: List<Thing>) = things.sortedWith(compareBy({ it.place!!.row }, { it.place!!.column }))

    /** The free place nearest to this one, further down when the screen is full. */
    private fun nearest(wanted: DashboardPlace, taken: Collection<DashboardPlace>, grid: DashboardGrid): DashboardPlace {
        var best: DashboardPlace? = null
        var least = Int.MAX_VALUE
        var depth = grid.rows
        while (best == null) {
            for (row in 0..depth - wanted.height) for (column in 0..grid.columns - wanted.width) {
                val place = DashboardPlace(column, row, wanted.width, wanted.height)
                val distance = abs(column - wanted.column) + abs(row - wanted.row)
                if (distance < least && taken.none(place::overlaps)) { best = place; least = distance }
            }
            depth += wanted.height
        }
        return best
    }

    /**
     * Whether everything covers exactly one screen, with widgets along its last column and row. Icons there would leave
     * gaps, since they don't grow.
     */
    private fun isFull(things: List<Thing>): Boolean {
        val widgets = things.filter { !it.isFixed }.map { it.place!! }
        val places = things.map { it.place!! }
        return widgets.any { it.column + it.width == OLDER_COLUMNS } && widgets.any { it.row + it.height == OLDER_ROWS } &&
            places.all { it.row + it.height <= OLDER_ROWS } && places.sumOf { it.width * it.height } == OLDER_COLUMNS * OLDER_ROWS
    }

    /**
     * The size of an icon where everything is one or two of it each way, in whole steps, and something is only one. None
     * for a full screen, which fewer cells would leave partly empty.
     */
    private fun stepOf(things: List<Thing>): Int? {
        if (things.any { it.isFrame } || isFull(things)) return null
        val places = things.map { it.place!! }
        return OLDER_UNITS.find { unit ->
            places.all { listOf(it.column, it.row, it.width, it.height).all { each -> each % unit == 0 } && max(it.width, it.height) <= 2 * unit } &&
                places.any { it.width == unit || it.height == unit }
        }
    }

    /**
     * An arrangement an older version saved, on this one's grid. Each edge goes to the nearest line, so what touched still
     * does and what filled the screen still fills it. Rows of icons and small widgets would come out uneven that way, so
     * there each step is a cell, unless they fill the screen. Only something that would be too small for its content goes
     * elsewhere.
     */
    private fun fromOlder(things: List<Thing>): Map<String, DashboardPlace> {
        val step = stepOf(things)
        // Halves go up, as the web's rounding has them.
        fun scaled(value: Int, cells: Int, of: Int) = if (step != null) value / step else floor(value.toDouble() * cells / of + 0.5).toInt()
        fun across(column: Int) = scaled(column, DashboardGrid.WIDE.columns, OLDER_COLUMNS)
        fun down(row: Int) = scaled(row, DashboardGrid.WIDE.rows, OLDER_ROWS)
        val made = LinkedHashMap<String, DashboardPlace>()
        for (thing in inReadingOrder(things)) {
            val place = thing.place!!
            val (left, top) = across(place.column) to down(place.row)
            val (width, height) = across(place.column + place.width) - left to down(place.row + place.height) - top
            val (wide, tall) = if (thing.isFixed) thing.min else max(thing.min.first, width) to max(thing.min.second, height)
            made[thing.id] = nearest(DashboardPlace(left, top, wide, tall), made.values, DashboardGrid.WIDE)
        }
        return made
    }

    /**
     * A wide arrangement on an upright screen: in the order it is read in, each in the first space that fits. An app that
     * runs and is wider than half of it takes its whole width, since little fits beside one.
     */
    private fun turned(things: List<Thing>): Map<String, DashboardPlace> {
        val made = LinkedHashMap<String, DashboardPlace>()
        val columns = DashboardGrid.UPRIGHT.columns
        for (thing in inReadingOrder(things)) {
            val place = thing.place!!
            val width = if (thing.isFrame && place.width > columns / 2) columns else min(place.width, columns)
            made[thing.id] = firstFree(width, place.height, made.values, 0, columns)
        }
        return made
    }

    /** The first free place of this size from a column on, by row and then from the left. */
    private fun firstFree(width: Int, height: Int, taken: Collection<DashboardPlace>, from: Int, columns: Int): DashboardPlace {
        var row = 0
        while (true) {
            for (column in from..columns - width) DashboardPlace(column, row, width, height).let { if (taken.none(it::overlaps)) return it }
            row++
        }
    }

    /** How many rows a dashboard has: the screen's, or as many as reach what is lowest. */
    private fun rowsOf(places: Collection<DashboardPlace>, grid: DashboardGrid) = max(grid.rows, places.maxOfOrNull { it.row + it.height } ?: 0)

    /** Puts each thing in the first space it fits from a column on, so many times its size. */
    private fun flow(things: List<Thing>, scale: Pair<Int, Int>, taken: Collection<DashboardPlace>, from: Int, grid: DashboardGrid): Map<String, DashboardPlace> {
        val all = taken.toMutableList()
        val made = LinkedHashMap<String, DashboardPlace>()
        for (thing in things) {
            val (across, height) = when {
                thing.isFrame -> grid.columns / 2 to grid.rows / 2
                thing.isFixed -> thing.units
                else -> thing.units.first * scale.first to thing.units.second * scale.second
            }
            val place = firstFree(min(across, grid.columns - from), height, all, from, grid.columns)
            all += place
            made[thing.id] = place
        }
        return made
    }

    /**
     * Where everything on a dashboard is. What was saved with a place has it, and the rest goes in the first space that
     * fits. On a dashboard with no places at all, the apps that run share three quarters of the screen, or all of it with
     * nothing else, and widgets are twice their size while everything fits the screen.
     */
    private fun placesOf(things: List<Thing>, grid: DashboardGrid): Map<String, DashboardPlace> {
        val places = LinkedHashMap<String, DashboardPlace>()
        for (thing in things) thing.place?.let { if (places.values.none(it::overlaps)) places[thing.id] = it }
        val isArranged = places.isNotEmpty()
        var from = 0
        if (!isArranged) {
            val frames = things.filter { it.isFrame }
            val isBeside = frames.size < things.size
            // On an upright screen they are as wide as it is, and the rest goes under them.
            val width = if (isBeside) BESIDE else grid.columns
            val lines = ceil(frames.size / 2.0).toInt()
            val room = if (isBeside) min(BESIDE, grid.rows) else grid.rows
            val height = if (lines == 0) FRAME_MIN else max(FRAME_MIN, room / lines)
            frames.forEachIndexed { index, frame ->
                // Two to a row, and the last of an odd number has a row to itself.
                val isAlone = index == frames.lastIndex && index % 2 == 0
                val first = if (isAlone) width else ceil(width / 2.0).toInt()
                val row = index / 2 * height
                places[frame.id] = if (index % 2 == 1) DashboardPlace(first, row, width - first, height) else DashboardPlace(0, row, first, height)
            }
            if (frames.isNotEmpty() && width < grid.columns) from = width
        }
        val rest = things.filter { it.id !in places }
        val taken = places.values.toList()
        val rows = rowsOf(taken, grid)
        // Beside the apps they can be twice as wide even where there is no room for twice as tall.
        val scales = if (isArranged) listOf(1 to 1) else listOfNotNull(2 to 2, (2 to 1).takeIf { from > 0 }, 1 to 1)
        var made = emptyMap<String, DashboardPlace>()
        for (scale in scales) {
            made = flow(rest, scale, taken, from, grid)
            if (rowsOf(made.values, grid) <= rows) break
        }
        return places + made
    }
}
