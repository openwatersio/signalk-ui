package io.openwaters.signalk.server

import io.openwaters.signalk.core.Backups
import io.openwaters.signalk.core.Restoring
import io.openwaters.signalk.core.string
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.IOException
import java.io.InputStream
import java.time.Duration

/** Where a backup is made and downloaded, for [download]. */
fun backup(includePlugins: Boolean) = "/skServer/backup?includePlugins=$includePlugins"

/**
 * A backup the server has unpacked, which it keeps for 15 minutes.
 *
 * @property names what is in it that can be put back.
 * @property cookie tells the server which one it is.
 */
data class CheckedBackup(val names: List<String>, val cookie: String?)

/** The file on this device couldn't be read, which says nothing about the boat. */
class UnreadableFile(cause: Exception) : IOException(cause)

/**
 * Sends a backup to the server, which says what is in it. It ends when whoever asked has left the page.
 *
 * @param open the file, which is read as it is sent, since a backup with plugins is larger than what fits in memory.
 */
suspend fun Session.checkBackup(name: String, open: () -> InputStream): CheckedBackup {
    val form = MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("file", name, FileBody(open)).build()
    val (names, headers) = reachable().send("/skServer/validateBackup", form, UNPACKING)
    return CheckedBackup(
        (names as? JsonArray ?: throw ServerError(200, "Signal K answered with something else.")).mapNotNull { it.string },
        headers.values("Set-Cookie").map { it.substringBefore(';') }.find { it.startsWith("restoreSession=") },
    )
}

/**
 * Puts back what was chosen, also when whoever asked has left the page. How that goes is in [Session.restoring].
 *
 * @return the restore's ID there.
 */
fun Session.restore(backup: CheckedBackup, names: List<String>): Int {
    val id = lastRestore.incrementAndGet()
    fun change(how: (Restoring) -> Restoring) = restoreNow.update { if (it?.id == id) how(it) else it }
    restoreNow.value = Restoring(id)
    scope.launch(line) {
        try {
            val before = era
            // The server repeats the last restore's status to each new connection, and nothing after that is an earlier one's.
            // What it says of this one can overtake its answer, which comes over another connection.
            withTimeoutOrNull(ATTEMPT_LIMIT_MS) { hearsEvents.first { it } } ?: throw IOException("Nothing says how it would go.")
            val http = reachable()
            checkStill(before, http)
            change { it.sent(isLost = !hearsEvents.value) }
            http.ask("/skServer/restore", Backups.request(names), cookie = backup.cookie)
        } catch (error: IOException) {
            change { it.refused(Session.wordsFor(error)) }
        }
    }
    return id
}

/** The server says nothing while it unpacks a backup, which takes a small computer minutes when plugins are in it. */
private val UNPACKING: Duration = Duration.ofMinutes(10)

private class FileBody(private val open: () -> InputStream) : RequestBody() {
    override fun contentType() = "application/octet-stream".toMediaType()

    override fun writeTo(sink: BufferedSink) = reading(open).use { file ->
        val part = ByteArray(64 * 1024)
        while (true) {
            val count = reading { file.read(part) }
            if (count < 0) break
            sink.write(part, 0, count)
        }
    }

    /** Whatever the app that holds the file throws comes through as it is. */
    private inline fun <T> reading(read: () -> T): T = try {
        read()
    } catch (error: Exception) {
        throw UnreadableFile(error)
    }
}
