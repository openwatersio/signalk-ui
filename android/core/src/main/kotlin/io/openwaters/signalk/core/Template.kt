package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * A template for a dashboard: it looks at what the boat reports and makes a widget for everything it finds, as the web UI does.
 * What it makes is an ordinary dashboard, as it would be saved. The cases in test/contract/templates.json hold both to the same
 * answers.
 */
internal class Template(val id: String, val name: String, val icon: String, val body: Part, val isThereAtFirst: Boolean = true) {
    /** One rule: where to look, and which widget to make for what is found. */
    sealed class Rule(val widget: String, val size: CellSize?) {
        /** Devices, by what their paths start with. The widget shows what is under each. */
        class Devices(val kinds: List<String>, widget: String, size: CellSize) : Rule(widget, size)

        /** Values, each shown from the first of its paths with a value, or else the first the boat reports. */
        class Values(val all: List<List<String>>, size: CellSize? = null) : Rule("number", size)
    }

    /**
     * A part of a dashboard. A stack shares its room among its children by their shares, and what the boat has nothing for takes
     * none. The widgets that rules find share theirs evenly, and are all of one size.
     */
    sealed interface Part {
        class Stack(val isRow: Boolean, vararg val parts: Pair<Int, Part>) : Part
        data object Chart : Part
        class Widgets(vararg val rules: Rule) : Part
    }

    /** The widgets each rule makes on this boat. A [page] saved by the template's name has changes of its own to them. */
    private fun found(data: BoatData, page: JsonElement? = null): Map<Rule, List<JsonObject>> {
        fun strings(key: String) = page[key].array.mapNotNull { it.string }
        val hidden = strings("hidden").toSet()
        val order = strings("order")
        val taken = mutableSetOf<String>()
        return rulesOf(body).associateWith { rule ->
            val sizes = WidgetFile.ALL[rule.widget]?.sizes.orEmpty()
            find(rule, data)
                // Something two rules both find is shown by the first. Hidden at one path it stays hidden, whichever of its paths it
                // is found at now.
                .filter { (found, paths) -> taken.add(found) && paths.none { it in hidden } }
                .map { it.first }
                .sortedBy { order.indexOf(it).let { at -> if (at < 0) order.size else at } }
                .map { found ->
                    // A size is kept only if the widget still comes in it.
                    val size = CellSize.of(page["sizes"][found].string)?.takeIf { it in sizes } ?: rule.size
                    JsonObject(listOfNotNull(
                        "type" to JsonPrimitive("widget"), "id" to JsonPrimitive("$id:$found"), "widget" to JsonPrimitive(rule.widget),
                        size?.let { "size" to JsonPrimitive(it.id) },
                        if (rule is Rule.Values) "paths" to valueAt(found) else "root" to JsonPrimitive(found),
                    ).toMap())
                }
        }
    }

    /** Everything it makes on this boat, each in its place, a dashboard at a time: what one doesn't hold goes on the next. */
    private fun dashboards(data: BoatData, chart: BoatApp?): List<List<JsonObject>> {
        val left = found(data).toMutableMap()
        var hasChart = chart != null
        fun has(part: Part): Boolean = when (part) {
            is Part.Stack -> part.parts.any { has(it.second) }
            Part.Chart -> hasChart
            is Part.Widgets -> part.rules.any { left.getValue(it).isNotEmpty() }
        }
        fun fill(part: Part, place: DashboardPlace): List<JsonObject> = when (part) {
            is Part.Stack -> {
                val children = part.parts.filter { has(it.second) }
                val shares = children.map { it.first }
                if (part.isRow) cut(place.column, place.width, shares).zip(children) { (start, length), child -> fill(child.second, place.copy(column = start, width = length)) }.flatten()
                else cut(place.row, place.height, shares).zip(children) { (start, length), child -> fill(child.second, place.copy(row = start, height = length)) }.flatten()
            }
            Part.Chart -> listOf(placed(mapOf("type" to JsonPrimitive("frame"), "id" to JsonPrimitive("$id:chart"), "app" to JsonPrimitive(chart!!.id)), place))
            is Part.Widgets -> {
                val widgets = part.rules.flatMap { left.getValue(it) }
                val sizes = widgets.map { WidgetFile.ALL[it["widget"].string]?.sizes.orEmpty() }.reduce { all, each -> all.filter { it in each } }
                val places = share(widgets.size, part.rules.first().size ?: CellSize.SMALL, sizes, place)
                var rest = places.size
                for (rule in part.rules) {
                    val own = left.getValue(rule)
                    left[rule] = own.drop(rest)
                    rest = (rest - own.size).coerceAtLeast(0)
                }
                widgets.zip(places, ::placed)
            }
        }
        val made = mutableListOf<List<JsonObject>>()
        while (has(body)) {
            val next = fill(body, DashboardPlace(0, 0, DashboardGrid.WIDE.columns, DashboardGrid.WIDE.rows))
            // Nothing that is left fits a whole dashboard.
            if (next.isEmpty()) break
            made += next
            hasChart = false
        }
        return made
    }

    companion object {
        private val SPEED = listOf("navigation.speedOverGround", "navigation.speedThroughWater")
        private val COURSE = listOf("navigation.courseOverGroundTrue", "navigation.headingTrue", "navigation.headingMagnetic")
        private val WIND = listOf("environment.wind.speedApparent", "environment.wind.speedTrue")
        private val DEPTH = listOf("environment.depth.belowTransducer", "environment.depth.belowKeel", "environment.depth.belowSurface")

        /** What most boats report and most people look for first, in the order Home starts with them. Each is one number, from one of these paths. */
        val ESSENTIALS = listOf(SPEED, COURSE, WIND, DEPTH)

        private fun values(vararg paths: String) = Part.Widgets(Rule.Values(paths.map { listOf(it) }))
        private fun devices(widget: String, size: CellSize, vararg kinds: String) = Rule.Devices(kinds.toList(), widget, size)

        private val ALL = listOf(
            Template(
                "underway", "Underway", "sailboat",
                Part.Stack(isRow = true, 3 to Part.Chart, 1 to Part.Widgets(Rule.Values(listOf(SPEED, DEPTH, WIND, COURSE), CellSize.WIDE))),
            ),
            Template(
                "electrical", "Electrical", "battery",
                Part.Widgets(
                    devices("battery", CellSize.WIDE, "electrical.batteries."),
                    devices("solar-charger", CellSize.WIDE, "electrical.solar."),
                    devices("charger", CellSize.WIDE, "electrical.chargers."),
                    devices("alternator", CellSize.WIDE, "electrical.alternators."),
                ),
            ),
            Template(
                "tanks", "Tanks", "droplet",
                Part.Widgets(
                    devices("tank", CellSize.TALL, "tanks.fuel."),
                    devices("tank", CellSize.TALL, "tanks.freshWater."),
                    devices("tank", CellSize.TALL, "tanks.wasteWater.", "tanks.blackWater."),
                    devices("tank", CellSize.TALL, "tanks.liveWell.", "tanks.lubrication.", "tanks.gas.", "tanks.ballast.", "tanks.baitWell."),
                ),
            ),
            Template("engines", "Engines", "engine", Part.Widgets(devices("engine", CellSize.LARGE, "propulsion."))),
            Template(
                "sailing", "Sailing", "wind",
                Part.Stack(
                    isRow = false,
                    1 to values(
                        "environment.wind.angleApparent", "environment.wind.speedApparent", "environment.wind.angleTrueWater",
                        "environment.wind.speedTrue", "environment.wind.directionTrue",
                    ),
                    1 to values(
                        "navigation.speedOverGround", "navigation.speedThroughWater", "navigation.courseOverGroundTrue",
                        "navigation.headingTrue", "navigation.headingMagnetic", "performance.velocityMadeGood",
                    ),
                    1 to values("environment.depth.belowTransducer", "environment.depth.belowKeel", "environment.depth.belowSurface"),
                ),
                isThereAtFirst = false,
            ),
        )

        /** The dashboards a Home nobody has arranged has after its first, from what the boat has now. */
        fun startPages(data: BoatData, chart: BoatApp?): List<JsonObject> = ALL.filter { it.isThereAtFirst }.flatMap { template ->
            template.dashboards(data, chart).mapIndexed { index, items ->
                // One that takes what the first doesn't hold is called by where it is, as after any dashboard that is full.
                val named = if (index > 0) mapOf("id" to JsonPrimitive("${template.id}-${index + 1}"))
                else mapOf("id" to JsonPrimitive(template.id), "name" to JsonPrimitive(template.name), "icon" to JsonPrimitive(template.icon))
                JsonObject(named + mapOf("spacing" to JsonPrimitive("tight"), "items" to JsonArray(items)))
            }
        }

        /** The template a dashboard was saved by the name of, as versions 0.1 and 0.2 of the web UI did. */
        fun of(page: JsonElement): Template? = page["preset"].string?.let { id -> ALL.find { it.id == id } }

        /**
         * A dashboard saved by its template's name as the ordinary one it stands for on this boat: what the template finds, then what
         * was added to it. Any other is already one.
         */
        fun asOrdinary(page: JsonObject, id: String, data: BoatData): JsonObject {
            val template = of(page) ?: return page
            // Named for the page as well, since another made from the same template can have the same widgets.
            val widgets = template.found(data, page).values.flatten().map { JsonObject(it + ("id" to JsonPrimitive("$id:${it["id"].string}"))) }
            return JsonObject(page - setOf("preset", "hidden", "order", "sizes") + ("items" to JsonArray(widgets + page["items"].array)))
        }

        /** A widget's one value, as it is saved. */
        fun valueAt(path: String) = JsonObject(mapOf("value" to JsonObject(mapOf("path" to JsonPrimitive(path)))))

        private fun rulesOf(part: Part): List<Rule> = when (part) {
            is Part.Stack -> part.parts.flatMap { rulesOf(it.second) }
            Part.Chart -> emptyList()
            is Part.Widgets -> part.rules.toList()
        }

        /** The devices or values a rule names, in a steady order. Each comes with every path it could have been found at. */
        private fun find(rule: Rule, data: BoatData): List<Pair<String, List<String>>> = when (rule) {
            is Rule.Values -> rule.all.mapNotNull { paths -> data.firstReported(paths)?.to(paths) }
            is Rule.Devices -> {
                // Only what reports something its widget shows is one.
                val shown = WidgetFile.ALL[rule.widget]?.slots.orEmpty().mapNotNull { it.under }.toSet()
                rule.kinds.flatMap { kind ->
                    data.items.keys.filter { it.startsWith(kind) }.mapNotNull { path ->
                        val dot = path.indexOf('.', kind.length)
                        if (dot > 0 && path.substring(dot + 1) in shown) path.take(dot) else null
                    }.distinct().sortedWith(IN_ORDER).map { it to listOf(it) }
                }
            }
        }

        private val PARTS = Regex("""\d+|\D+""")

        /**
         * By name whatever the capitals, and by size where there are numbers in it, so 2 comes before 10. Small letters come
         * first, and then what differs only in how a number is written goes by its characters.
         */
        private val IN_ORDER = Comparator<String> { one, other ->
            val (ones, others) = listOf(one, other).map { name -> PARTS.findAll(name).map { it.value }.toList() }
            fun first(order: (String, String) -> Int) = ones.zip(others).firstNotNullOfOrNull { (a, b) ->
                (if (a[0].isDigit() && b[0].isDigit()) a.toBigInteger().compareTo(b.toBigInteger()) else order(a, b)).takeIf { it != 0 }
            }
            first { a, b -> a.compareTo(b, ignoreCase = true) } ?: ones.size.compareTo(others.size).takeIf { it != 0 }
                ?: first { a, b -> b.compareTo(a) } ?: one.compareTo(other)
        }

        private fun placed(item: Map<String, JsonElement>, place: DashboardPlace): JsonObject {
            val cells = listOf(place.column, place.row, place.width, place.height).map { JsonPrimitive(it) }
            return JsonObject(item + ("places" to JsonObject(mapOf(DashboardGrid.WIDE.id to JsonArray(cells)))))
        }

        /** Cuts a length into whole cells by these shares, as even as they go. Each comes with where it starts. */
        private fun cut(from: Int, length: Int, shares: List<Int>): List<Pair<Int, Int>> {
            val edges = shares.runningFold(0, Int::plus).map { from + (length * it / shares.sum().toDouble()).roundToInt() }
            return edges.zipWithNext { start, end -> start to end - start }
        }

        /** How many times its own size a widget is made to fill the room it has, so one alone doesn't fill a screen. */
        private const val MOST = 3

        /**
         * The places of this many widgets of one size that share a place evenly, by row and then from the left. Fewer when it doesn't
         * hold them all. Those beside each other are as wide as each other, even where that leaves a column empty. Where the rows don't
         * come out even the first are a cell taller, since what comes first matters most.
         *
         * @param sizes those every one of them can be drawn at.
         */
        private fun share(count: Int, size: CellSize, sizes: List<CellSize>, place: DashboardPlace): List<DashboardPlace> {
            if (sizes.isEmpty()) return emptyList()
            val mostColumns = place.width / sizes.minOf { it.columns }
            val mostRows = place.height / sizes.minOf { it.rows }
            val held = min(count, mostColumns * mostRows)
            val (columns, rows) = (1..min(held, mostColumns)).map { it to (held + it - 1) / it }.filter { it.second <= mostRows }.maxByOrNull { (columns, rows) ->
                val width = place.width / columns
                val height = place.height / rows.toDouble()
                // The largest widgets win, unless they are drawn at another size for it or leave much of the room empty.
                val isItself = CellSize.drawnIn(width, height.roundToInt(), sizes) == size
                val empty = 1 - held * width / (rows * place.width).toDouble()
                minOf(width / size.columns.toDouble(), height / size.rows, MOST.toDouble()) - (if (isItself) 0.0 else 0.1) - empty / 2
            } ?: return emptyList()
            val width = min(place.width / columns, size.columns * MOST)
            val tall = min(place.height, rows * size.rows * MOST)
            val taller = tall % rows
            return List(held) { index ->
                val line = index / columns
                DashboardPlace(place.column + index % columns * width, place.row + line * (tall / rows) + min(line, taller), width, tall / rows + if (line < taller) 1 else 0)
            }
        }
    }
}

/** The first of these with a value, or else the first the boat reports. */
internal fun BoatData.firstReported(paths: List<String>): String? =
    paths.find { path -> items[path]?.let { it.value != JsonNull } == true } ?: paths.find { it in items }
