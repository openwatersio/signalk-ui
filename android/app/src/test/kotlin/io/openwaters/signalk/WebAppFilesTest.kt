package io.openwaters.signalk

import android.Manifest
import android.app.Application
import android.content.Intent
import android.content.pm.ProviderInfo
import android.net.Uri
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.DocumentsProvider
import android.provider.MediaStore
import android.webkit.WebChromeClient.FileChooserParams
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.pages.WebAppFiles
import io.openwaters.signalk.pages.camerasFor
import io.openwaters.signalk.pages.chooserFor
import io.openwaters.signalk.pages.discardEmpty
import io.openwaters.signalk.pages.fill
import io.openwaters.signalk.pages.nameFor
import io.openwaters.signalk.pages.mayLeave
import io.openwaters.signalk.pages.rememberWebAppFiles
import io.openwaters.signalk.pages.saverFor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.io.IOException
import java.io.InputStream

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36])
class WebAppFilesTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun onlySomeoneCanStartAMessageOrACall() {
        for (scheme in listOf("mailto", "tel")) {
            assertTrue(mayLeave(scheme, isTouched = true))
            assertFalse(mayLeave(scheme, isTouched = false))
        }
        assertTrue(mayLeave("https", isTouched = false))
        for (scheme in listOf("intent", "file", "content", null)) assertFalse(mayLeave(scheme, isTouched = true))
    }

    /** The page would load again if the boat only seemed to be gone. */
    @Test fun anAppALinkLedToIsInFrontUntilSomeoneComesBack() {
        lateinit var files: WebAppFiles
        compose.setContent { files = rememberWebAppFiles("http://boat") {} }
        val mail = Intent(Intent.ACTION_VIEW, Uri.parse("mailto:skipper@example.com"))
        shadowOf(ApplicationProvider.getApplicationContext<Application>()).checkActivities(true)
        files.showElsewhere(mail)
        compose.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        assertFalse(files.isOut)
        compose.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)

        shadowOf(ApplicationProvider.getApplicationContext<Application>()).checkActivities(false)
        files.showElsewhere(mail)
        files.showElsewhere(mail)
        // In a window beside this one, nobody has left, and leaving later has nothing to do with it.
        assertFalse(files.isOut)
        SystemClock.setCurrentTimeMillis(SystemClock.uptimeMillis() + 60_000)
        compose.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        assertFalse(files.isOut)
        compose.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)

        files.showElsewhere(mail)
        compose.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        assertTrue(files.isOut)
        compose.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        assertFalse(files.isOut)
    }

    @Test fun offersOnlyWhatThePageTakes() {
        assertEquals("*/*", chooserFor(emptyList(), isForSeveral = false).type)
        assertEquals("*/*", chooserFor(listOf(""), isForSeveral = false).type)
        assertEquals("image/*", chooserFor(listOf("image/*"), isForSeveral = false).type)
        assertEquals("application/json", chooserFor(listOf(".json", "application/json"), isForSeveral = false).type)
        val several = chooserFor(listOf(".JSON, text/csv"), isForSeveral = true)
        assertEquals("*/*", several.type)
        assertArrayEquals(arrayOf("application/json", "text/csv"), several.getStringArrayExtra(Intent.EXTRA_MIME_TYPES))
        assertTrue(several.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false))
    }

    @Test fun offersTheCameraOnlyForPicturesAndVideos() {
        assertEquals(emptyList<String>(), camerasFor(emptyList()))
        assertEquals(emptyList<String>(), camerasFor(listOf(".gpx", "text/csv")))
        assertEquals(listOf(MediaStore.ACTION_IMAGE_CAPTURE), camerasFor(listOf(".jpg")))
        assertEquals(listOf(MediaStore.ACTION_IMAGE_CAPTURE, MediaStore.ACTION_VIDEO_CAPTURE), camerasFor(listOf("image/*, video/*")))
    }

    private class Asks(private val accept: String, private val wantsCamera: Boolean) : FileChooserParams() {
        override fun getMode() = MODE_OPEN
        override fun getAcceptTypes() = arrayOf(accept)
        override fun isCaptureEnabled() = wantsCamera
        override fun getTitle() = null
        override fun getFilenameHint() = null
        override fun createIntent() = Intent()
    }

    private val Intent.place get() = getParcelableExtra(MediaStore.EXTRA_OUTPUT, Uri::class.java)!!

    /** All in one test, since the provider remembers the folder of the first. */
    @Test fun givesThePageWhatTheCameraTook() {
        val files = WebAppFiles("http://boat.local", context)
        val shown = mutableListOf<Intent>()
        files.showChooser = { shown.add(it) }
        var got: List<Uri>? = null
        fun ask(accept: String, wantsCamera: Boolean): Intent {
            got = null
            files.choose(Asks(accept, wantsCamera)) { got = it?.toList() }
            return shown.last()
        }
        fun take(camera: Intent) = context.contentResolver.openOutputStream(camera.place)!!.use { it.write(1) }
        fun isThere(camera: Intent) = runCatching { context.contentResolver.openInputStream(camera.place)!!.close() }.isSuccess

        val first = ask("image/*", wantsCamera = true)
        assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, first.action)
        take(first)
        files.answered(true, null)
        assertEquals(listOf(first.place), got)

        // One that someone decided against goes at once, and isn't an answer to anything.
        val second = ask("image/*", wantsCamera = true)
        take(second)
        files.answered(false, null)
        assertNull(got)
        assertFalse(isThere(second))
        val route = Uri.parse("content://files/route.gpx")
        ask(".gpx", wantsCamera = false)
        files.answered(true, arrayOf(route))
        assertEquals(listOf(route), got)

        // Neither is an earlier one, which the page can still read.
        val sheet = ask("image/*,video/*", wantsCamera = false)
        assertEquals(Intent.ACTION_CHOOSER, sheet.action)
        assertEquals(2, sheet.getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS, Intent::class.java)!!.size)
        files.answered(true, arrayOf(route))
        assertEquals(listOf(route), got)
        assertTrue(isThere(first))
        assertEquals(1, File(context.cacheDir, "web-app-camera").list()!!.size)
        files.forgetTaken()
        assertFalse(isThere(first))

        // One that wants the camera for either still leaves the choice.
        assertEquals(Intent.ACTION_CHOOSER, ask("image/*,video/*", wantsCamera = true).action)
        files.answered(false, null)

        // A device without a camera still has files, and so does one with no room for a picture.
        files.showChooser = { shown.add(it); it.action != MediaStore.ACTION_IMAGE_CAPTURE }
        assertEquals(Intent.ACTION_CHOOSER, ask("image/*", wantsCamera = true).action)
        files.answered(false, null)
        val folder = File(context.cacheDir, "web-app-camera")
        folder.deleteRecursively()
        folder.writeText("in the way")
        assertEquals(Intent.ACTION_GET_CONTENT, ask("image/*", wantsCamera = true).action)
    }

    @Test fun offersEverythingForAnEndingItDoesNotKnow() {
        for (accept in listOf(listOf(".gpx"), listOf(".gpx", ".json"))) {
            val chooser = chooserFor(accept, isForSeveral = false)
            assertEquals("*/*", chooser.type)
            assertNull(chooser.getStringArrayExtra(Intent.EXTRA_MIME_TYPES))
            assertFalse(chooser.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, true))
        }
    }

    @Test fun namesAFileAsABrowserDoes() {
        val url = "http://boat.local/files/log.csv?day=1"
        assertEquals("log.csv", nameFor(url, "", "text/plain", given = ""))
        assertEquals("monday.csv", nameFor(url, "attachment", "text/csv", given = "monday.csv"))
        assertEquals("track 1.gpx", nameFor(url, "attachment; filename=\"track 1.gpx\"", "text/xml", given = "monday.csv"))
        assertEquals("trip.gpx", nameFor("blob:http://boat.local/2f7c", "", "application/gpx+xml", given = "trip.gpx"))
    }

    @Test fun keepsTheEndingOfAFileAndroidHasNoTypeFor() {
        assertEquals("application/octet-stream", saverFor("trip.gpx").type)
        assertEquals("application/octet-stream", saverFor("trip").type)
        assertEquals("application/json", saverFor("home.JSON").type)
        assertEquals("trip.gpx", saverFor("trip.gpx").getStringExtra(Intent.EXTRA_TITLE))
    }

    @Test fun shortensALongNameAndKeepsItsEnding() {
        val name = nameFor("blob:http://boat/1", "", "", "x".repeat(2_000_000) + ".gpx")
        assertEquals("x".repeat(116) + ".gpx", name)
    }

    @Test fun aDownloadThatDidNotComeRemovesOnlyAnEmptyFile() {
        val (made, someones) = files()
        for (file in listOf(made, someones)) context.discardEmpty(file.place)
        assertFalse(made.exists())
        assertEquals("years of routes", someones.readText())
    }

    @Test fun aDownloadThatDidNotFitDeletesOnlyANewFile() {
        val (made, someones) = files()
        for (file in listOf(made, someones)) assertThrows(IOException::class.java) { context.fill(file.place, Broken()) }
        assertFalse(made.exists())
        // It can be damaged by then, and only its owner may remove it.
        assertEquals("x".repeat(10), someones.readText())
    }

    @Test fun aDownloadReplacesAllOfAFile() {
        val (_, someones) = files()
        context.fill(someones.place, "new".byteInputStream())
        assertEquals("new", someones.readText())
    }

    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val File.place get() = DocumentsContract.buildDocumentUri("places", path)

    /** One the system has just made for a download, and one that someone chose to replace. */
    private fun files(): List<File> {
        Robolectric.buildContentProvider(Places::class.java).create(ProviderInfo().apply {
            authority = "places"
            exported = true
            grantUriPermissions = true
            readPermission = Manifest.permission.MANAGE_DOCUMENTS
            writePermission = Manifest.permission.MANAGE_DOCUMENTS
        })
        return listOf("made.gpx" to "", "routes.gpx" to "years of routes").map { (name, text) ->
            File(context.cacheDir, name).apply { writeText(text) }
        }
    }

    /** Gives half a file. */
    private class Broken : InputStream() {
        private var left = 10

        override fun read(): Int = if (left-- > 0) 'x'.code else throw IOException("No room.")

        // The one it stands in for hands over what it has first.
        override fun read(into: ByteArray, from: Int, length: Int): Int {
            into[from] = read().toByte()
            return 1
        }
    }

    class Places : DocumentsProvider() {
        override fun onCreate() = true
        override fun queryRoots(projection: Array<String>?) = null
        override fun queryDocument(id: String, projection: Array<String>?) = null
        override fun queryChildDocuments(id: String, projection: Array<String>?, order: String?) = null
        override fun openDocument(id: String, mode: String, signal: CancellationSignal?): ParcelFileDescriptor =
            ParcelFileDescriptor.open(File(id), ParcelFileDescriptor.parseMode(mode))
        override fun deleteDocument(id: String) {
            File(id).delete()
        }
    }
}
