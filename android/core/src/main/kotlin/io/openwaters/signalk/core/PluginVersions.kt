package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * The versions of a package that npm has, for choosing one. The web's is src/plugins/versions.ts.
 *
 * @property recent The last few releases, and any test versions newer than the newest of them. Newest first.
 * @property all Every version the author hasn't withdrawn. Newest first.
 * @property newest The one the author means people to use.
 * @property tags The names the author gave a version, such as `beta`.
 */
data class PluginVersions(val recent: List<String>, val all: List<String>, val newest: String?, val tags: Map<String, List<String>>) {
    companion object {
        private const val RECENT_RELEASES = 5

        private class Parsed(version: String) {
            private val parts = version.substringBefore('+').split('-')
            val numbers = parts[0].split('.').map { it.toLongOrNull() ?: 0 }
            val pre = parts.drop(1).joinToString("-").let { if (it.isEmpty()) emptyList() else it.split('.') }
        }

        private fun isNumber(part: String) = part.isNotEmpty() && part.all { it in '0'..'9' }

        private fun isTestVersion(version: String) = Parsed(version).pre.isNotEmpty()

        /** Orders versions the way semver does. Negative when [a] is the older. */
        fun compare(a: String, b: String): Int {
            val x = Parsed(a)
            val y = Parsed(b)
            for (i in 0 until 3) {
                val difference = (x.numbers.getOrNull(i) ?: 0).compareTo(y.numbers.getOrNull(i) ?: 0)
                if (difference != 0) return difference
            }
            // A release is newer than its own test versions.
            if (x.pre.isEmpty() || y.pre.isEmpty()) return y.pre.size.compareTo(x.pre.size)
            for (i in 0 until maxOf(x.pre.size, y.pre.size)) {
                val p = x.pre.getOrNull(i) ?: return -1
                val q = y.pre.getOrNull(i) ?: return 1
                if (p == q) continue
                val isNumberP = isNumber(p)
                val isNumberQ = isNumber(q)
                // As long as the author likes, so compared as digits and not as a number that has a limit.
                if (isNumberP && isNumberQ) return p.trimStart('0').let { a -> q.trimStart('0').let { b -> if (a.length != b.length) a.length.compareTo(b.length) else a.compareTo(b) } }
                if (isNumberP != isNumberQ) return if (isNumberP) -1 else 1
                return p.compareTo(q)
            }
            return 0
        }

        /** From what npm says about a package, in its short form. */
        fun from(packument: JsonElement?): PluginVersions {
            val all = (packument["versions"] as? JsonObject).orEmpty().filter { (_, version) -> version["deprecated"].string.isNullOrEmpty() }.keys.sortedWith { a, b -> compare(b, a) }
            val firstRelease = all.indexOfFirst { !isTestVersion(it) }
            val releases = all.filter { !isTestVersion(it) }.take(RECENT_RELEASES)
            val recent = if (firstRelease < 0) all else all.take(firstRelease) + releases
            val named = (packument["dist-tags"] as? JsonObject).orEmpty().mapNotNull { (tag, version) -> version.string?.let { tag to it } }
            // `latest` only says which is newest, which the order already shows.
            val tags = named.filter { it.first != "latest" }.groupBy({ it.second }, { it.first })
            return PluginVersions(recent, all, named.firstOrNull { it.first == "latest" }?.second ?: releases.firstOrNull(), tags)
        }
    }
}
