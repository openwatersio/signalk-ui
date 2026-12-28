package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin

/** One of a widget's values as it is drawn. */
data class WidgetSlot(
    val name: String,
    /** The number, with a degree or percent sign against it. Any other unit is on its own. */
    val number: ValuePart,
    val unit: String?,
    /** The longest an angle from the bow reads, so that it turns without changing size. */
    val widest: String,
    /** Where the value is in its range, from 0 to 1. Without a range there is nothing to draw it against. */
    val share: Double?,
    /** The ends of its range, as they read. */
    val ends: Pair<String, String>?,
    val bands: List<Band>,
    val dial: Dial,
    val level: UrgentLevel?,
    val message: String?,
    /** The server stopped hearing it. */
    val isStale: Boolean,
    /** For something that is on or off: which, or what it last was. */
    val isOn: Boolean?,
    val path: String,
    /** The one source someone chose to read it from. */
    val source: String?,
    /** Whether something on the boat takes a write to it, and it is on, off or no longer heard. */
    val canSwitch: Boolean,
) {
    /** Part of a dial or a bar in an alarm zone, from 0 to 1. */
    data class Band(val from: Double, val to: Double, val level: UrgentLevel)

    /** How a dial turns, in degrees clockwise from the top. An angle can run the other way. */
    data class Dial(
        val start: Double,
        val sweep: Double,
        /** An angle is a direction to point in, where anything else is an amount to fill up to. */
        val isAngle: Boolean,
    )

    internal val hasValue get() = number.text != NOTHING

    /** All of it in words. */
    val said get() = listOfNotNull(BoatData.text(listOf(number)), unit).joinToString(" ")
}

/** A widget as it is drawn: its name, and what is in it at its size. */
data class WidgetDrawing(
    val title: String,
    /** What to call it where the title doesn't fit. */
    val short: String? = null,
    val called: Called? = null,
    /** What it says in place of its values. */
    val note: String? = null,
    val part: WidgetPart? = null,
    val slots: Map<String, WidgetSlot> = emptyMap(),
    /** Its values in words. */
    val spoken: String = "",
    /** The value a touch opens: the first one drawn. */
    val opens: String? = null,
    /** The most serious zone that a value is in, and what the zone says. */
    val level: UrgentLevel? = null,
    val message: String? = null,
) {
    /** Which of its two names someone asked for. */
    enum class Called { SHORT, FULL }

    /** Whether something in it takes touches of its own. */
    val hasControl get() = part?.hasControl == true

    /** Nothing it shows has been heard lately. */
    val isStale get() = slots.isNotEmpty() && slots.values.all { it.isStale }
}

private const val TURN = 2 * PI

/**
 * What a widget draws of this boat.
 *
 * @param definitions the server's units, for a widget that has one of its own.
 */
fun BoatData.draw(widget: Widget, definitions: JsonElement? = null): WidgetDrawing {
    val options = widget.fields["options"]
    val label = options["label"].string?.ifEmpty { null }
    val file = WidgetFile.ALL[widget.kind] ?: return WidgetDrawing(label ?: "Widget", note = "“${widget.kind}” isn’t available here.")
    val root = widget.fields["root"].string?.ifEmpty { null }
    val chosen = file.slots.mapNotNull { slot ->
        val choice = Choice.of(widget.fields["paths"][slot.id]) ?: if (root != null && slot.under != null) Choice("$root.${slot.under}") else null
        choice?.let { slot to it }
    }
    if (chosen.isEmpty() || file.slots.any { slot -> slot.isRequired && chosen.none { it.first.id == slot.id } }) {
        return WidgetDrawing(file.name, note = "Choose ${withArticle(file.device?.title ?: "Value")}")
    }
    val decimals = options["decimals"].number?.takeIf { it in 0.0..3.0 && it % 1 == 0.0 }?.toInt()
    val slots = chosen.filter { (slot, choice) -> slot.isRequired || choice.path in items }.associate { (slot, choice) ->
        slot.id to slotOf(slot, choice, label.takeIf { file.device == null }, decimals, definitions)
    }
    val first = chosen.find { it.first.id in slots }?.second?.path
    val (name, short) = when {
        file.device != null && root != null -> deviceNames(root, file.device.each, file.device.noun)
        first != null -> (items[first] ?: Item(first, Reading(JsonNull))).let { it.name to shortNameOf(it) }
        else -> file.name to null
    }
    val part = file.layOut(widget.size, file.slots.map { it.id }.toSet() - slots.keys) { slots[it]?.level?.let { level -> level.ordinal + 1 } ?: 0 }
        ?: return WidgetDrawing(label ?: name, note = "Not reported right now")
    // The first of those that are as serious.
    val worst = file.slots.mapNotNull { slots[it.id] }.filter { it.level != null }.maxByOrNull { it.level!! }
    val values = spokenOf(file, slots)
    return WidgetDrawing(
        // Someone's own name for it has no shorter form.
        label ?: name, short.takeIf { label == null },
        called = WidgetDrawing.Called.entries.find { it.name.lowercase() == options["name"].string },
        part = part, slots = slots,
        spoken = values.ifEmpty { listOf(if (slots.values.all { it.isStale }) "Not heard lately" else "No value") }.joinToString(),
        opens = part.slots.firstNotNullOfOrNull { slots[it]?.path } ?: first,
        level = worst?.level, message = worst?.message,
    )
}

/** Each value it has in words. A whole is said with its part, and without one it says what it is. */
private fun spokenOf(file: WidgetFile, slots: Map<String, WidgetSlot>): List<String> {
    // What something last was isn't how it stands.
    fun known(id: String) = slots[id]?.takeIf { it.hasValue }
    return file.slots.mapNotNull { each ->
        val slot = known(each.id) ?: return@mapNotNull null
        val part = file.fields.find { it.of == each.id }
        if (part != null && known(part.id) != null) return@mapNotNull null
        val field = file.fields.find { it.id == each.id }
        val whole = field?.of?.let(::known)?.let { "of ${it.said}" }
        listOfNotNull(if (part == null) field?.label else pathName(each.id), slot.said, whole).joinToString(" ")
    }
}

private fun BoatData.slotOf(slot: WidgetFile.Slot, choice: Choice, label: String?, decimals: Int?, definitions: JsonElement?): WidgetSlot {
    val item = items[choice.path]
    val reading = item?.let(choice::readingOf)
    val value = reading?.value.number
    val scale = item?.meta?.fields?.get("displayScale")
    val known = Defaults.at(choice.path)
    val isTurn = item?.meta?.units == "rad"
    val isSided = isTurn && (choice.hasSides ?: Angles.hasSides(item.meta, choice.path))
    val isStale = reading?.isTimedOut == true
    val last = if (isStale) reading.lastValue else reading?.value
    val isOn = if (slot.isFlag) last.bool else null
    // What it last was isn't how it stands.
    val (number, unit) = if (!slot.isFlag) read(choice, decimals, definitions)
    else ValuePart(text = if (isStale || isOn == null) NOTHING else if (isOn) "On" else "Off") to null
    val units = item?.let { displayUnitsOf(it, choice.unit, definitions) }
    // What someone set, then the value's own with its gaps filled from the defaults, then 0 to 1 for a ratio. Zones aren't a range: they
    // mark the bad ends.
    val range = choice.range
        ?: item?.let { rangeOf(scale["lower"].number ?: known?.lower, scale["upper"].number ?: known?.upper) }
        ?: (0.0..1.0).takeIf { item?.meta?.units == "ratio" }
        ?: if (isTurn && slot.isDial) (if (isSided) -PI..PI else 0.0..TURN) else null
    val drawn = if (isTurn && range != null) range.start..minOf(range.endInclusive, range.start + TURN) else range
    fun share(value: Double) = drawn!!.let { ((value - it.start) / (it.endInclusive - it.start)).coerceIn(0.0, 1.0) }
    fun shown(value: Double) = plain(significant(units?.formula?.let { Units.convert(value, it) } ?: value, 3))
    val zone = if (choice.ignoresZones) null else item?.let { zoneOf(it, choice) }
    val zones = if (choice.ignoresZones || drawn == null) emptyList() else item?.meta?.fields?.get("zones").array
    val isFromBottom = choice.isZeroAtBottom ?: ((scale["zero"].string ?: known?.zero) == "bottom")
    return WidgetSlot(
        name = label ?: item?.name ?: choice.path, number = number, unit = unit,
        widest = if (isSided) Angles.part(PI, units, decimals).text else number.text,
        share = if (value == null || drawn == null) null else share(if (isTurn) placeOf(value, drawn, isSided) else value),
        ends = range?.let { shown(it.start) to shown(it.endInclusive) },
        bands = zones.flatMap { each ->
            val level = levelOf(each) ?: return@flatMap emptyList()
            val lower = each["lower"].number
            val upper = each["upper"].number
            // A zone can be given a turn away from the range.
            (if (isTurn && lower != null && upper != null) -2..2 else 0..0).mapNotNull { turns ->
                val from = share((lower ?: drawn!!.start) + turns * TURN)
                val to = share((upper ?: drawn!!.endInclusive) + turns * TURN)
                WidgetSlot.Band(from, to, level).takeIf { to > from }
            }
        },
        dial = if (isTurn && drawn != null) dialOf(drawn, isFromBottom) else WidgetSlot.Dial(-135.0, 270.0, isAngle = false),
        level = zone?.level, message = zone?.message, isStale = isStale, isOn = isOn, path = choice.path, source = choice.source,
        canSwitch = slot.isFlag && item?.meta?.fields?.get("supportsPut").bool == true && (isOn != null || isStale && (last ?: JsonNull) == JsonNull),
    )
}

/** An angle's own size, so a degree is as wide on every dial. Starboard is to the right of zero wherever zero is. */
private fun dialOf(range: ClosedFloatingPointRange<Double>, isFromBottom: Boolean): WidgetSlot.Dial {
    val from = Math.toDegrees(range.start)
    val sweep = Math.toDegrees(range.endInclusive - range.start)
    return if (isFromBottom) WidgetSlot.Dial(180 - from, -sweep, isAngle = true) else WidgetSlot.Dial(from, sweep, isAngle = true)
}

/**
 * Where an angle is in a range no wider than a turn, however the device counts. Outside it, that is the end on the angle's own side of
 * the boat, or for an angle without sides the nearest one.
 */
private fun placeOf(angle: Double, range: ClosedFloatingPointRange<Double>, isSided: Boolean): Double {
    if (angle in range) return angle
    val turned = angle - TURN * floor((angle - range.start) / TURN)
    if (turned <= range.endInclusive) return turned
    if (isSided) return (if (abs(angle) > PI) atan2(sin(angle), cos(angle)) else angle).coerceIn(range.start, range.endInclusive)
    return if (turned - range.endInclusive < range.start + TURN - turned) range.endInclusive else range.start
}

/** "a value", "an engine", in the words of a sentence. */
private fun withArticle(noun: String) = noun.lowercase().let { (if (it.first() in "aeiou") "an " else "a ") + it }
