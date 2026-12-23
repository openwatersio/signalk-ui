package io.openwaters.signalk

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import io.openwaters.signalk.core.Look
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTest {
    /** Every role, by name. A color is a value class, so its getters return the packed number. */
    private fun roles(scheme: ColorScheme) = ColorScheme::class.java.methods
        .filter { it.name.startsWith("get") && it.name.endsWith("-0d7_KjU") && it.parameterCount == 0 }
        .associate { it.name.removePrefix("get").removeSuffix("-0d7_KjU") to Color((it.invoke(scheme) as Long).toULong()) }

    @Test fun everyRoleComesFromTheTokens() {
        for (look in Look.entries) {
            val tokens = with(look.palette) {
                setOf(
                    page, card, foreground, mutedForeground, border, muted, primary, primaryForeground, destructive,
                    destructiveForeground, 0x000000,
                )
            }
            val roles = roles(colorScheme(look))
            assertTrue("found only ${roles.size} roles", roles.size >= 48)
            assertEquals(look.name, emptyMap<String, Color>(), roles.filterValues { it.toArgb() and 0xFFFFFF !in tokens })
        }
    }

    /** Night protects night vision, so nothing on the screen may have more than a little green or blue in it. */
    @Test fun nightIsRed() {
        val lit = roles(colorScheme(Look.NIGHT)).filterValues { it.green > it.red / 2 || it.blue > it.red / 2 }
        assertEquals(emptyMap<String, Color>(), lit.filterValues { it != Color.Black })
    }

    @Test fun picturesHaveNoGreenOrBlueAtNight() {
        val night = requireNotNull(pictureFilter(Look.NIGHT))
        fun lit(row: Int) = 255 * (night[row, 0] + night[row, 1] + night[row, 2]) + night[row, 4]
        assertTrue("green ${lit(1)}, blue ${lit(2)}, red ${lit(0)}", lit(1) <= lit(0) / 2 && lit(2) <= lit(0) / 2)
        assertEquals(null, pictureFilter(Look.LIGHT))
    }
}
