package io.openwaters.signalk

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.unit.em
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.Side
import io.openwaters.signalk.core.ValuePart

/** A value from the boat, with a chevron on the side an angle is on. */
@Composable
fun ReadingText(parts: List<ValuePart>, style: TextStyle, color: Color = LocalContentColor.current) {
    val spoken = BoatData.text(parts)
    val shown = buildAnnotatedString {
        parts.forEachIndexed { index, part ->
            if (index > 0) append(", ")
            part.name?.let { append("$it ") }
            // Where a value stands alone both sides keep their room, so the number stays put when it changes sides.
            val keepsRoom = part.isSided && parts.size == 1
            if (part.side == Side.PORT) appendInlineContent(PORT, " ") else if (keepsRoom) appendInlineContent(NEITHER, " ")
            append(part.text)
            if (part.side == Side.STARBOARD) appendInlineContent(STARBOARD, " ") else if (keepsRoom) appendInlineContent(NEITHER, " ")
        }
    }
    CompositionLocalProvider(LocalContentColor provides color) {
        Text(shown, Modifier.clearAndSetSemantics { text = AnnotatedString(spoken) }, inlineContent = CHEVRONS, style = style.steady)
    }
}

/** How many characters show, which leaves out the side that only a screen reader says. */
val List<ValuePart>.shownLength get() = BoatData.text(map { it.copy(side = null) }).length

private const val PORT = "port"
private const val STARBOARD = "starboard"
private const val NEITHER = "neither"

private val CHEVRONS = mapOf(PORT to chevron(R.drawable.ic_port), STARBOARD to chevron(R.drawable.ic_starboard), NEITHER to chevron(null))

private fun chevron(icon: Int?) = InlineTextContent(Placeholder(0.7.em, 0.7.em, PlaceholderVerticalAlign.TextCenter)) {
    if (icon != null) Icon(painterResource(icon), contentDescription = null, Modifier.fillMaxSize())
}
