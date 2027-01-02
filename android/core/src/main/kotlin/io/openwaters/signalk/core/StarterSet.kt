package io.openwaters.signalk.core

/**
 * Our own names, short lines and categories for the plugins people are most likely to want. contract/starter-set.md is the
 * only copy, as it is on the web, so a change to that table changes the app.
 */
object StarterSet {
    data class Entry(val name: String, val line: String, val category: Int)

    private val parsed by lazy {
        parse(StarterSet::class.java.getResourceAsStream("/starter-set.md")!!.use { it.readBytes().decodeToString() })
    }

    /** The categories, in the order of the headings. */
    val categories: List<String> get() = parsed.first
    /** By package name. */
    val entries: Map<String, Entry> get() = parsed.second

    private val ROW = Regex("""^\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| (.+?) \|$""")

    internal fun parse(markdown: String): Pair<List<String>, Map<String, Entry>> {
        val categories = mutableListOf<String>()
        val entries = mutableMapOf<String, Entry>()
        for (row in markdown.split('\n')) {
            if (row.startsWith("## ")) categories += row.drop(3).trim()
            val (id, name, line) = ROW.find(row)?.destructured ?: continue
            entries[id] = Entry(name, line, categories.lastIndex)
        }
        return categories to entries
    }
}
