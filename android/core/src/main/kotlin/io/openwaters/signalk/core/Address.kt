package io.openwaters.signalk.core

/** What to try for an address someone typed. */
sealed interface Address {
    /** Each server that could be meant, the likeliest first: a scheme, a host and a port, with nothing after them. */
    data class Candidates(val urls: List<String>) : Address

    /** It isn't an address. */
    data object Invalid : Address

    /** It asks for plain HTTP over the internet, which would show the sign-in to anyone on the way. */
    data object Insecure : Address

    companion object {
        private val SCHEME = Regex("^([a-z][a-z0-9+.-]*)://", RegexOption.IGNORE_CASE)
        private val NAME_PART = Regex("[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?")
        private val HTTPS_PORTS = setOf(443, 3443)
        private val LOCAL_ENDINGS = listOf(".local", ".lan", ".home", ".internal", ".home.arpa")

        fun of(text: String): Address {
            val typed = text.trim()
            val scheme = SCHEME.find(typed)?.groupValues?.get(1)?.lowercase()
            if (scheme != null && scheme != "http" && scheme != "https") return Invalid
            val authority = (if (scheme == null) typed else typed.substringAfter("://")).takeWhile { it !in "/?#" }.lowercase()
            val (host, port) = split(authority) ?: return Invalid
            val isLocal = isLocal(host)
            return when {
                scheme == "http" && !isLocal -> Insecure
                scheme != null -> Candidates(listOf(url(scheme, host, port)))
                port != null -> Candidates(
                    listOf("http", "https").filter { it == "https" || isLocal && port !in HTTPS_PORTS }.map { url(it, host, port) },
                )
                isLocal -> Candidates(
                    listOf(url("http", host, 3000), url("http", host, null), url("https", host, 3443), url("https", host, null)),
                )
                else -> Candidates(listOf(url("https", host, null), url("https", host, 3443)))
            }
        }

        private fun url(scheme: String, host: String, port: Int?): String {
            val isDefault = port == null || port == if (scheme == "http") 80 else 443
            return "$scheme://${if (':' in host) "[$host]" else host}${if (isDefault) "" else ":$port"}"
        }

        /** The host, without an IPv6 address's brackets, and the port when there is one. */
        private fun split(authority: String): Pair<String, Int?>? {
            val isBareV6 = authority.count { it == ':' } > 1 && !authority.startsWith("[")
            val host: String
            val rest: String
            when {
                isBareV6 -> { host = authority; rest = "" }
                authority.startsWith("[") -> {
                    host = authority.drop(1).substringBefore(']', missingDelimiterValue = "")
                    rest = authority.substringAfter(']', missingDelimiterValue = "x")
                }
                else -> {
                    host = authority.substringBefore(':')
                    rest = authority.drop(host.length)
                }
            }
            val isAddress = if (isBareV6 || authority.startsWith("[")) groupsOf(host) != null else isName(host) || bytesOf(host) != null
            if (!isAddress) return null
            if (rest.isEmpty()) return host to null
            if (!rest.startsWith(":") || rest.length > 6 || !rest.drop(1).all { it in '0'..'9' }) return null
            return rest.drop(1).toIntOrNull()?.takeIf { it in 1..65535 }?.let { host to it }
        }

        /** A name that ends in a number is a mistyped IPv4 address, which a browser refuses too. */
        private fun isName(host: String) =
            host.length in 1..253 && host.split('.').all(NAME_PART::matches) && !host.substringAfterLast('.').all { it in '0'..'9' }

        /** A part that starts with a zero is octal to some, who would go to another address than the one checked here. */
        private fun bytesOf(host: String): List<Int>? =
            host.split('.').takeIf { it.size == 4 && it.all { part -> part.length in 1..3 && part.all { c -> c in '0'..'9' } && (part == "0" || part[0] != '0') } }
                ?.map { it.toInt() }?.takeIf { bytes -> bytes.all { it <= 255 } }

        /** An IPv6 address's eight groups, or null when it isn't one. */
        private fun groupsOf(host: String): List<Int>? {
            fun read(part: String): List<Int>? = if (part.isEmpty()) emptyList() else part.split(':').map { group ->
                if (group.length !in 1..4 || !group.all { it in '0'..'9' || it in 'a'..'f' }) return null
                group.toInt(16)
            }
            val halves = host.split("::")
            if (halves.size > 2) return null
            val start = read(halves[0]) ?: return null
            if (halves.size == 1) return start.takeIf { it.size == 8 }
            val end = read(halves[1]) ?: return null
            val missing = 8 - start.size - end.size
            return if (missing < 1) null else start + List(missing) { 0 } + end
        }

        /** Whether one of the [Candidates] is on this device's own network, which Android asks about before an app may reach it. */
        fun isNearby(url: String) = split(url.substringAfter("://"))?.let { (host) -> isLocal(host) } == true

        /** Whether it can only be on the network this device is on, or on a VPN to it. */
        internal fun isLocal(host: String): Boolean {
            bytesOf(host)?.let { (a, b) ->
                return a == 10 || a == 127 || a == 172 && b in 16..31 || a == 192 && b == 168 || a == 169 && b == 254 ||
                    // What Tailscale and other private networks give out.
                    a == 100 && b in 64..127
            }
            groupsOf(host)?.let { groups ->
                return groups == List(7) { 0 } + 1 || groups[0] and 0xFFC0 == 0xFE80 || groups[0] and 0xFE00 == 0xFC00
            }
            return '.' !in host || LOCAL_ENDINGS.any(host::endsWith)
        }
    }
}
