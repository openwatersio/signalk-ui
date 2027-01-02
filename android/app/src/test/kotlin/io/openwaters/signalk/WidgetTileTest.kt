package io.openwaters.signalk

import android.app.Application
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.Delta
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.draw
import io.openwaters.signalk.pages.WidgetTile
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** What a widget says to a screen reader, and that each kind draws in the room it has. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = Application::class, sdk = [36])
class WidgetTileTest {
    @get:Rule val compose = createComposeRule()

    private val boat = BoatData().apply(Delta.from(Json.parseToJsonElement("""{"updates":[{
        "values":[{"path":"a.level","value":0.12},{"path":"a.angle","value":-0.7},{"path":"a.quiet","value":null,"state":{"timedOut":true,"lastValue":{"value":1}}},{"path":"a.on","value":true}],
        "meta":[
            {"path":"a.level","value":{"units":"ratio","displayName":"Fuel","displayUnits":{"formula":"value * 100","symbol":"%","displayFormat":"0"},"zones":[{"upper":0.15,"state":"warn","message":"Nearly empty"}]}},
            {"path":"a.angle","value":{"units":"rad","displayName":"Rudder"}},
            {"path":"a.on","value":{"displayName":"Light","supportsPut":true}}
        ]}]}""")), 0)

    private fun widget(kind: String, size: String, path: String) = Home.of(
        emptyList(), Json.parseToJsonElement("""{"pages":[{"items":[{"type":"widget","id":"1","widget":"$kind","size":"$size","paths":{"value":{"path":"$path"}}}]}]}""").jsonObject, null,
    ).items(null).filterIsInstance<Home.Item.Tile>().first()

    private fun show(tile: Home.Item.Tile, onValue: (String) -> Unit = {}) = compose.setContent {
        SignalKTheme(Look.LIGHT) { WidgetTile(boat.draw(tile.widget), tile.size, onValue, Modifier.size(84.dp, 124.dp)) }
    }

    @Test fun saysItsNameValueAndAlarmInOne() {
        val opened = mutableListOf<String>()
        show(widget("bar", "1x1", "a.level")) { opened += it }
        compose.onNodeWithContentDescription("Fuel, 12%, Warning, Nearly empty").performClick()
        assertEquals(listOf("a.level"), opened)
        // None of its parts is read again.
        assertEquals(1, compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.ContentDescription)).fetchSemanticsNodes().size)
    }

    @Test fun drawsEveryKindInTheRoomItHas() {
        val tiles = listOf("number" to "level", "bar" to "level", "gauge" to "level", "gauge" to "angle", "number" to "quiet", "gauge" to "quiet", "switch" to "on", "switch" to "quiet", "graph" to "level", "graph" to "angle", "graph" to "quiet")
            .flatMap { (kind, path) -> listOf("1x1", "2x1", "1x2", "2x2").map { widget(kind, it, "a.$path") } }
        var at by mutableStateOf(tiles[0] to 1f)
        compose.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f, at.second)) {
                SignalKTheme(Look.LIGHT) {
                    // A tile grows with the text, except as wide as the screen lets it.
                    key(at) { WidgetTile(boat.draw(at.first.widget), at.first.size, {}, Modifier.size(84.dp * at.first.size.columns, 124.dp * at.first.size.rows * at.second)) }
                }
            }
        }
        for (tile in tiles) for (scale in listOf(1f, 2f)) {
            at = tile to scale
            compose.waitForIdle()
            val pixels = compose.onRoot().captureToImage().toPixelMap()
            // Its name takes the top. The rest is under that.
            val under = (pixels.height / 3 until pixels.height - 4).flatMap { y -> (4 until pixels.width - 4).map { pixels[it, y] } }.distinct()
            assertTrue("${boat.draw(tile.widget)} at ${tile.size}, text at $scale", under.size > 1)
        }
    }
}
