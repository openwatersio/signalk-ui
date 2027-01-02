package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PhotosTest {
    private val now = 1_782_043_200_000L
    private val hour = 3_600_000L
    private val scene = Scene(mapOf("sky" to "storm"))

    private fun photo(id: Int, sky: String = "storm", isKept: Boolean = false) = """{"id":$id,"brightness":0.5,"sky":"$sky","kept":$isKept}"""
    private fun photos(vararg all: String) = Photos(Photos.listed(Json.parseToJsonElement("""{"photos":[${all.joinToString()}]}""")))
    private fun Photos.shownAt(time: Long, choice: Background = Background.Automatic) = shown(choice, scene, now = time)?.photo?.id

    @Test fun readsWhatTheBoatLists() {
        assertEquals(listOf(1L), photos(photo(1), """{"by":"Nobody"}""").all.map { it.id })
        assertEquals(emptyList<Photo>(), Photos.listed(Json.parseToJsonElement("\"<html>\"")))
    }

    @Test fun aPhotosPageIsOnTheWeb() {
        fun page(url: String) = Photo.from(Json.parseToJsonElement("""{"id":1,"brightness":0.5,"url":"$url"}"""))!!.page
        assertEquals("https://www.pexels.com/photo/1/", page("https://www.pexels.com/photo/1/"))
        assertNull(page("tel:112"))
    }

    @Test fun aPhotoThatIsGoneIsLeftOut() {
        val photos = photos(photo(1, sky = "clear"), photo(2))
        assertEquals(2L, photos.shownAt(now))
        assertEquals(1L, photos.failed(2, 404, now).shownAt(now + 1000 * hour))
        // Someone picked it, and another has to do.
        assertEquals(1L, photos.failed(2, 404, now).shownAt(now, Background.Chosen(2)))
    }

    @Test fun oneThatCannotBeDrawnIsTriedAgainInAnHour() {
        val photos = photos(photo(1, sky = "clear"), photo(2)).failed(2, 200, now)
        assertEquals(1L, photos.shownAt(now + hour - 1))
        assertEquals(2L, photos.shownAt(now + hour))
    }

    @Test fun aBoatThatIsOfflineShowsOneItHas() {
        val photos = photos(photo(1, sky = "clear", isKept = true), photo(2), photo(3)).failed(2, 502, now)
        assertEquals(1L, photos.shownAt(now))
        assertNotEquals(1L, photos.shownAt(now + hour))
    }

    @Test fun narrowsThemDownToAKindOfScene() {
        fun kinds(scene: String) = Photo.from(Json.parseToJsonElement("""{"id":1,"brightness":0.5$scene}"""))!!.let { photo ->
            assertEquals("/signalk-ui/backgrounds/1.small.jpg", photo.smallPath)
            PhotoKind.entries.filter { it.has(photo) }.drop(1)
        }
        assertEquals(
            listOf(PhotoKind.FAIR, PhotoKind.TROPICS, PhotoKind.AT_ANCHOR),
            kinds(""","light":"day","sky":"cloud","sea":"calm","setting":"tropical","activity":"anchored""""),
        )
        assertEquals(
            listOf(PhotoKind.FOUL, PhotoKind.HIGH_LATITUDES, PhotoKind.UNDER_WAY),
            kinds(""","light":"day","sky":"overcast","sea":"heavy","setting":"highlatitude","activity":"sailing""""),
        )
        assertEquals(listOf(PhotoKind.LOW, PhotoKind.FOG, PhotoKind.AT_ANCHOR), kinds(""","light":"dawn","sky":"fog","activity":"docked""""))
        assertEquals(listOf(PhotoKind.LOW, PhotoKind.FOUL, PhotoKind.UNDER_WAY), kinds(""","light":"golden","sky":"rain","activity":"motoring""""))
        assertEquals(listOf(PhotoKind.NIGHT), kinds(""","light":"dusk","sky":"clear""""))
        assertEquals(emptyList<PhotoKind>(), kinds(""))
    }

    @Test fun aChoiceReadsBackAsItWasSaved() {
        for (choice in listOf(Background.Automatic, Background.None, Background.Chosen(66107))) assertEquals(choice, Background.from(choice.json))
        for (other in listOf("null", "{}", """{"kind":"photo"}""", """{"kind":"other"}""")) assertNull(Background.from(Json.parseToJsonElement(other)))
    }
}
