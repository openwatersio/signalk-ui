package io.openwaters.signalk

import android.Manifest
import android.app.Application
import android.content.Intent
import android.content.pm.ProviderInfo
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.DocumentsProvider
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.pages.chooserFor
import io.openwaters.signalk.pages.discardEmpty
import io.openwaters.signalk.pages.fill
import io.openwaters.signalk.pages.nameFor
import io.openwaters.signalk.pages.saverFor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.io.IOException
import java.io.InputStream

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36])
class WebAppFilesTest {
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
