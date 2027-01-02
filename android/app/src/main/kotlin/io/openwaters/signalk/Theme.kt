package io.openwaters.signalk

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.LineBreak
import io.openwaters.signalk.core.Look

private fun color(rgb: Int) = Color(0xFF000000 or rgb.toLong())

/**
 * Material's roles, filled from our tokens. Every one is set: a role left out is Material's own purple, which at night is
 * a bright light in the wrong color.
 */
internal fun colorScheme(look: Look): ColorScheme {
    val palette = look.palette
    val page = color(palette.page)
    val card = color(palette.card)
    val text = color(palette.foreground)
    val muted = color(palette.muted)
    val mutedText = color(palette.mutedForeground)
    val primary = color(palette.primary)
    val onPrimary = color(palette.primaryForeground)
    val error = color(palette.destructive)
    val onError = color(palette.destructiveForeground)
    // A message at the bottom of the screen stands out by inverting, which at night would light up the cabin.
    val inverse = if (look == Look.NIGHT) muted else text
    val onInverse = if (look == Look.NIGHT) text else card
    return darkColorScheme(
        primary = primary,
        onPrimary = onPrimary,
        primaryContainer = primary,
        onPrimaryContainer = onPrimary,
        inversePrimary = onInverse,
        secondary = primary,
        onSecondary = onPrimary,
        secondaryContainer = muted,
        onSecondaryContainer = primary,
        tertiary = primary,
        onTertiary = onPrimary,
        tertiaryContainer = muted,
        onTertiaryContainer = primary,
        background = page,
        onBackground = text,
        surface = page,
        onSurface = text,
        surfaceVariant = muted,
        onSurfaceVariant = mutedText,
        surfaceTint = card,
        inverseSurface = inverse,
        inverseOnSurface = onInverse,
        error = error,
        onError = onError,
        errorContainer = error,
        onErrorContainer = onError,
        // Draws the edges of fields and switches, which need more contrast than the lines between rows.
        outline = mutedText,
        outlineVariant = color(palette.border),
        scrim = Color.Black,
        surfaceBright = card,
        surfaceDim = page,
        surfaceContainerLowest = card,
        surfaceContainerLow = card,
        surfaceContainer = card,
        surfaceContainerHigh = card,
        surfaceContainerHighest = muted,
        primaryFixed = primary,
        primaryFixedDim = primary,
        onPrimaryFixed = onPrimary,
        onPrimaryFixedVariant = onPrimary,
        secondaryFixed = muted,
        secondaryFixedDim = muted,
        onSecondaryFixed = primary,
        onSecondaryFixedVariant = primary,
        tertiaryFixed = muted,
        tertiaryFixedDim = muted,
        onTertiaryFixed = primary,
        onTertiaryFixedVariant = primary,
    )
}

/** The colors in use, for what Material has no role for. */
private val LocalLook = staticCompositionLocalOf { Look.LIGHT }

/** The colors someone has on. */
val MaterialTheme.look: Look
    @Composable get() = LocalLook.current

/** Something to look at soon. */
val MaterialTheme.warning: Color
    @Composable get() = color(LocalLook.current.palette.warning)

/** Turns a picture red at night, with white becoming the color of text. Null leaves it as it is. */
val MaterialTheme.pictureFilter: ColorMatrix?
    @Composable get() = pictureFilter(LocalLook.current)

internal fun pictureFilter(look: Look): ColorMatrix? {
    if (look != Look.NIGHT) return null
    val white = color(look.palette.foreground)
    fun row(share: Float) = listOf(0.2126f * share, 0.7152f * share, 0.0722f * share, 0f, 0f)
    return ColorMatrix((row(white.red) + row(white.green) + row(white.blue) + listOf(0f, 0f, 0f, 1f, 0f)).toFloatArray())
}

/** The lines of a heading are about the same length, so none holds one word. */
private val typography = Typography().run {
    fun TextStyle.balanced() = copy(lineBreak = LineBreak.Heading)
    copy(
        headlineLarge = headlineLarge.balanced(), headlineMedium = headlineMedium.balanced(), headlineSmall = headlineSmall.balanced(),
        titleLarge = titleLarge.balanced(), titleMedium = titleMedium.balanced(), titleSmall = titleSmall.balanced(),
    )
}

/**
 * The colors of a page with a photo behind it, if there is one, in the light ones as well: white on dark. The page itself and its title bar are
 * clear, and what sits on the photo lets a little of it through.
 */
@Composable
fun PhotoTheme(isOn: Boolean, content: @Composable () -> Unit) {
    val dark = colorScheme(Look.DARK)
    val quiet = Color.White.copy(alpha = 0.8f)
    val colors = dark.copy(
        background = Color.Transparent, surface = Color.Transparent, onBackground = Color.White, onSurface = Color.White, onSurfaceVariant = quiet,
        surfaceContainer = Color(0xCC101822),
    )
    CompositionLocalProvider(
        LocalLook provides if (isOn) Look.DARK else MaterialTheme.look, LocalContentColor provides if (isOn) Color.White else LocalContentColor.current,
    ) { MaterialTheme(colorScheme = if (isOn) colors else MaterialTheme.colorScheme, typography = MaterialTheme.typography, content = content) }
}

/** The edge words need that sit straight on a photo. */
val onPhoto = Shadow(Color.Black.copy(alpha = 0.7f), Offset(0f, 2f), blurRadius = 6f)

@Composable
fun SignalKTheme(look: Look, content: @Composable () -> Unit) = CompositionLocalProvider(LocalLook provides look) {
    MaterialTheme(colorScheme = colorScheme(look), typography = typography, content = content)
}
