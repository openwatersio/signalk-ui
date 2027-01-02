package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/** A kind of widget, as its file in contract/widgets has it: what it shows, most important first, and the sizes it comes in. */
internal class WidgetFile(
    val id: String, val name: String, val sizes: List<CellSize>, val defaultSize: CellSize, val device: Device?, val fields: List<Field>,
) {
    /** One thing a widget shows. */
    data class Field(
        /** What the choice for it is saved under. */
        val id: String,
        val show: Show,
        /** Where its value is, below the widget's device. */
        val path: String? = null,
        /** For a number that is part of something, where the whole is: a tank's capacity. */
        val of: String? = null,
        /** Which value it is, where the unit doesn't say. */
        val label: String? = null,
        val isMain: Boolean = false,
        val isRequired: Boolean = false,
        /** For a graph, how far back it goes, in seconds. */
        val span: Double? = null,
        /** For a graph, the lines it draws besides its own, on the same axis. */
        val lines: List<Line> = emptyList(),
    )

    /** One more line on a graph. */
    data class Line(val id: String, val path: String?)

    enum class Show { NUMBER, LEVEL, GAUGE, SWITCH, GRAPH }

    /** Where devices of a kind are, with `*` for each part of the path that tells one from another, and what one is. */
    class Device(val title: String, val each: String, val noun: String)

    /** Something the fields need from the boat. */
    class Slot(
        val id: String, val under: String?, val isDial: Boolean = false, val isFlag: Boolean = false, val isRequired: Boolean = false,
        val isLine: Boolean = false,
        /** For a further line of a graph, the slot of its first line, whose axis and unit it shares. */
        val with: String? = null,
    )

    /** The main one is first, since a touch opens the first the boat reports. */
    val slots = fields.sortedBy { !it.isMain }.flatMap { field ->
        listOfNotNull(
            Slot(
                field.id, field.path, isDial = field.show == Show.GAUGE, isFlag = field.show == Show.SWITCH, isRequired = field.isRequired,
                isLine = field.show == Show.GRAPH,
            ),
            field.of?.let { Slot(it, it) },
        ) + field.lines.map { Slot(it.id, it.path, isLine = true, with = field.id) }
    }

    /**
     * Lays the fields out for a size: the main one with at least as much room as any other, then as many of the rest as stay
     * readable. What the boat doesn't report leaves no gap, and where they don't all fit the most serious are kept.
     *
     * @param span how far back someone wants a graph to go, in seconds.
     * @param isVertical whether a graph's time runs up.
     * @param severity how serious the zone is that a value is in, and 0 when nothing is wrong.
     */
    fun layOut(
        size: CellSize, absent: Set<String>, span: Double? = null, isVertical: Boolean = false, severity: (String) -> Int = { 0 },
    ): WidgetPart? {
        val reported = fields.mapNotNull { field ->
            when {
                field.of == null || field.of in absent -> field.copy(of = null).takeIf { field.id !in absent }
                field.id !in absent -> field
                // A whole on its own says what it is.
                else -> Field(field.of, field.show, field.path, label = pathName(field.of), isMain = field.isMain)
            }
        }
        val main = reported.find { it.isMain } ?: reported.firstOrNull() ?: return null
        if (main.show == Show.GRAPH) return graphed(main, size, absent, span, isVertical)
        val wholes = fields.mapNotNull { it.of }.toSet()
        val portions = wholes + fields.filter { it.of != null }.map { it.id }
        fun seriousness(field: Field) = maxOf(severity(field.id), field.of?.let(severity) ?: 0)
        fun mostSerious(from: List<Field>, count: Int): List<Field> {
            val kept = from.sortedByDescending(::seriousness).take(count)
            return from.filter { it in kept }
        }

        if (reported.size > 1 && fields.all { it.show == Show.NUMBER && !it.isMain && it.of == null }) {
            val room = when (size) { CellSize.SMALL, CellSize.WIDE -> 2; CellSize.TALL -> 3; CellSize.LARGE -> 4 }
            return alike(mostSerious(reported, room), size)
        }
        val others = reported.filter {
            // One cell has no room for a line of words as well as a number and its bar, unless something is wrong.
            // A graph is drawn only where it leads.
            it != main && it.show != Show.GRAPH && !(size == CellSize.SMALL && it.id in portions && seriousness(it) == 0)
        }
        val rest = mostSerious(others, when (size) { CellSize.SMALL -> 1; CellSize.TALL, CellSize.WIDE -> 2; CellSize.LARGE -> 4 })
        val (lines, numbers) = rest.partition { it.id in portions }
        val body = arrange(main, numbers, size)
        if (lines.isEmpty()) return body
        val align = if (size == CellSize.WIDE) WidgetPart.Align.START else WidgetPart.Align.CENTER
        return WidgetPart.Column(listOf(body) + lines.map {
            if (it.id in wholes) WidgetPart.Portion(null, it.id, it.label, align) else WidgetPart.Portion(it.id, it.of, it.label, align)
        })
    }

    companion object {
        /** The built-in ones, by ID. */
        val ALL = builtInWidgets.mapNotNull { from(Json.parseToJsonElement(it)) }.associateBy { it.id }

        /** Nothing comes back for a file this version can't draw all of. */
        private fun from(json: JsonElement): WidgetFile? {
            if (json["widgets"].number != 1.0) return null
            val fields = json["fields"].array.map { field ->
                Field(
                    field["id"].string ?: return null, Show.entries.find { it.name.lowercase() == field["show"].string } ?: return null,
                    field["path"].string, field["of"].string, field["label"].string, field["main"].bool == true, field["required"].bool == true,
                    field["span"].number?.takeIf { it > 0 }, field["lines"].array.mapNotNull { line -> line["id"].string?.let { Line(it, line["path"].string) } },
                )
            }
            return WidgetFile(
                json["id"].string ?: return null, json["name"].string ?: return null, json["sizes"].array.mapNotNull { CellSize.of(it.string) },
                CellSize.of(json["defaultSize"].string) ?: return null,
                json["device"]?.let { Device(it["title"].string ?: return null, it["each"].string ?: return null, it["noun"].string ?: return null) },
                fields,
            )
        }

        /** Fields that matter alike: side by side where the tile is wide, and under each other where it isn't. */
        private fun alike(fields: List<Field>, size: CellSize): WidgetPart {
            if (size.columns == 1) return WidgetPart.Column(listOf(readings(fields, WidgetPart.Align.CENTER)))
            val columns = if (size == CellSize.WIDE) fields.size else if (fields.size > 2) 2 else 1
            return WidgetPart.Column(listOf(WidgetPart.Equals(fields.map { WidgetPart.Number(it.id, WidgetPart.Align.CENTER, it.label) }, columns)))
        }

        private fun readings(fields: List<Field>, align: WidgetPart.Align, grow: Float = 1f, columns: Int = 1) =
            WidgetPart.Readings(fields.mapIndexed { index, field ->
                // A second column ends at the tile's edge.
                val own = if (columns == 1) align else if (index % columns == 0) WidgetPart.Align.START else WidgetPart.Align.END
                WidgetPart.Number(field.id, own, field.label)
            }, columns, grow)

        /** The main field: a dial, a switch, a number over its bar, or a number over its word and unit. */
        private fun lead(field: Field, align: WidgetPart.Align, grow: Float = 1f): List<WidgetPart> = when (field.show) {
            Show.GAUGE -> listOf(WidgetPart.Gauge(field.id, grow))
            Show.SWITCH -> listOf(WidgetPart.Control(field.id, grow))
            Show.NUMBER -> listOf(WidgetPart.Value(field.id, field.label, field.of, grow))
            Show.LEVEL -> listOf(WidgetPart.Inline(field.id, align, grow), WidgetPart.Bar(field.id))
            // It is laid out by itself.
            Show.GRAPH -> emptyList()
        }

        /** How far back a graph goes when neither it nor anyone says, in seconds. */
        private const val USUAL_SPAN = 3600.0

        /**
         * A graph: its newest value as a number, a key to the other lines the boat reports, and the lines. One cell has no room for the
         * key, and the largest size has the lines' names where they end instead, unless they run up and would end side by side.
         */
        private fun graphed(field: Field, size: CellSize, absent: Set<String>, span: Double?, isVertical: Boolean): WidgetPart {
            val others = field.lines.map { it.id }.filter { it !in absent }
            val hasKeys = others.isNotEmpty() && size != CellSize.SMALL && (size != CellSize.LARGE || isVertical)
            val align = if (size == CellSize.WIDE) WidgetPart.Align.START else WidgetPart.Align.CENTER
            val number = listOfNotNull(WidgetPart.Inline(field.id, align, 2f), if (hasKeys) WidgetPart.Keys(others) else null)
            val graph = WidgetPart.Graph(listOf(field.id) + others, span ?: field.span ?: USUAL_SPAN, isVertical, 3f)
            return if (size == CellSize.WIDE) WidgetPart.Row(listOf(WidgetPart.Column(number, 2f), graph)) else WidgetPart.Column(number + graph)
        }

        /** The main field in a tall tile, where a level stands up with its number under it. */
        private fun leadTall(field: Field, grow: Float = 1f) =
            if (field.show == Show.LEVEL) listOf(WidgetPart.Tower(field.id, 4f), WidgetPart.Inline(field.id, WidgetPart.Align.CENTER, grow))
            else lead(field, WidgetPart.Align.CENTER, grow)

        /** The main field, and the numbers beside it or under it. */
        private fun arrange(main: Field, rest: List<Field>, size: CellSize): WidgetPart {
            val center = WidgetPart.Align.CENTER
            if (rest.isEmpty()) return WidgetPart.Column(
                if (size == CellSize.TALL) leadTall(main) else lead(main, if (size == CellSize.WIDE) WidgetPart.Align.START else center),
            )
            val hasWords = rest.any { it.label != null }
            return when (size) {
                // One cell holds two numbers, or one number and its bar or dial. The second number says more.
                CellSize.SMALL -> {
                    val isStacked = main.show == Show.NUMBER && (main.label != null || main.of != null)
                    val first = if (isStacked) lead(main, center, 3f) else listOf(WidgetPart.Inline(main.id, center, 3f))
                    // A word can go under its number, which then needs as much height as the main one.
                    WidgetPart.Column(first + readings(rest, center, if (hasWords) 3f else 2f))
                }
                CellSize.WIDE -> {
                    // A dial is as wide as it is tall, so more of the width goes to words.
                    val (first, second) = if (main.show == Show.GAUGE) 2f to 3f else if (hasWords) 1f to 1f else 3f to 2f
                    WidgetPart.Row(listOf(
                        WidgetPart.Column(lead(main, WidgetPart.Align.START), first), WidgetPart.Column(listOf(readings(rest, WidgetPart.Align.END)), second),
                    ))
                }
                // One cell is too narrow for two numbers side by side.
                CellSize.TALL -> WidgetPart.Column(leadTall(main, 2f) + readings(rest, center, rest.size.toFloat()))
                CellSize.LARGE -> {
                    // A word and a number need the width, so up to three have a line each. One on its own sits under the main field.
                    val columns = if (rest.size == 1 || hasWords && rest.size < 4) 1 else 2
                    val rows = (rest.size + columns - 1) / columns
                    WidgetPart.Column(
                        lead(main, center, if (main.show == Show.GAUGE) 5f else 3f) +
                            readings(rest, if (hasWords) WidgetPart.Align.END else center, rows.toFloat(), columns),
                    )
                }
            }
        }
    }
}

/** A part of a widget as it is drawn: a value in one of the ways there are, or others side by side or under each other. */
sealed interface WidgetPart {
    enum class Align { START, CENTER, END }

    /** One of several values that matter alike, in numbers of one size. */
    data class Number(val slot: String, val align: Align, val label: String?)

    /** Its share of the room beside its siblings. Without one it takes what it needs. */
    val grow: Float

    /** The values it draws, in their order. */
    val slots: List<String>

    data class Row(val parts: List<WidgetPart>, override val grow: Float = 1f) : WidgetPart {
        override val slots get() = parts.flatMap { it.slots }.distinct()
    }

    data class Column(val parts: List<WidgetPart>, override val grow: Float = 1f) : WidgetPart {
        override val slots get() = parts.flatMap { it.slots }.distinct()
    }

    /** A number with its word and unit under it, and the whole it is part of. */
    data class Value(val slot: String, val label: String?, val of: String?, override val grow: Float) : WidgetPart {
        override val slots get() = listOfNotNull(slot, of)
    }

    /** A number with its unit after it. */
    data class Inline(val slot: String, val align: Align, override val grow: Float) : WidgetPart {
        override val slots get() = listOf(slot)
    }

    /** Each beside its word, or over it. */
    data class Readings(val numbers: List<Number>, val columns: Int, override val grow: Float) : WidgetPart {
        override val slots get() = numbers.map { it.slot }

        /** How many gaps there are between its rows. */
        val gaps get() = (numbers.size - 1) / columns
    }

    /** Each over its word and unit. */
    data class Equals(val numbers: List<Number>, val columns: Int) : WidgetPart {
        override val grow get() = 1f
        override val slots get() = numbers.map { it.slot }
    }

    data class Bar(val slot: String) : WidgetPart {
        override val grow get() = 0f
        override val slots get() = listOf(slot)
    }

    /** A level that stands up. */
    data class Tower(val slot: String, override val grow: Float) : WidgetPart {
        override val slots get() = listOf(slot)
    }

    data class Gauge(val slot: String, override val grow: Float) : WidgetPart {
        override val slots get() = listOf(slot)
    }

    data class Control(val slot: String, override val grow: Float) : WidgetPart {
        override val slots get() = listOf(slot)
    }

    /** Lines over time, [span] seconds back. Time runs to the right, or up with now at the top. */
    data class Graph(override val slots: List<String>, val span: Double, val isVertical: Boolean, override val grow: Float) : WidgetPart

    /** What each of a graph's further lines is, with its newest number. */
    data class Keys(override val slots: List<String>) : WidgetPart {
        override val grow get() = 0f
    }

    /** How much there is of a whole, on one line. */
    data class Portion(val slot: String?, val of: String?, val label: String?, val align: Align) : WidgetPart {
        override val grow get() = 0f
        override val slots get() = listOfNotNull(slot, of)
    }
}

internal val WidgetPart.hasControl: Boolean
    get() = when (this) {
        is WidgetPart.Row -> parts.any { it.hasControl }
        is WidgetPart.Column -> parts.any { it.hasControl }
        else -> this is WidgetPart.Control
    }
