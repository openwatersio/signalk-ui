package io.openwaters.signalk.core

import java.text.Collator
import kotlin.math.ln
import kotlinx.serialization.json.JsonElement
import kotlin.math.min

/**
 * Everything the plugin store offers, and how the pages that find a plugin put it in order. The web does the same in
 * src/plugins/catalog.ts and src/plugins/search.ts, and docs/features/plugins.md says why.
 */
class Catalog(val all: List<Plugin>, private val unlisted: Set<String> = emptySet()) {
    /**
     * Weekly downloads, GitHub stars, and how many other plugins recommend it, weighted equally. Each is on a log scale
     * and measured against the highest, so one huge number can't decide it.
     */
    val rank: Map<String, Double> by lazy {
        val recommendations = all.flatMap { it.recommends }.groupingBy { it }.eachCount()
        val signals = all.map { plugin -> listOf(plugin.downloadsPerWeek, plugin.stars, (recommendations[plugin.id] ?: 0).toDouble()).map { ln(1 + it) / ln(2.0) } }
        // What ships with the server is downloaded along with it, which would flatten everyone else.
        val highest = (0..2).map { signal -> (signals.filterIndexed { index, _ -> all[index].installed?.isBundled != true }.map { it[signal] } + 1.0).max() }
        all.mapIndexed { index, plugin -> plugin.id to signals[index].mapIndexed { signal, value -> min(1.0, value / highest[signal]) }.sum() }.toMap()
    }

    private val byRank = compareByDescending<Plugin> { rank[it.id] ?: 0.0 }
    private val offered by lazy { all.filter { it.installed == null && it.deprecated == null } }

    val popular: List<Plugin> by lazy { offered.sortedWith(byRank).take(SHORT_LIST) }

    /** Ones we chose that work and have an icon, newest first, without those [popular] already shows. */
    val recent: List<Plugin> by lazy {
        offered.filter { it.inStarterSet && it.icon != null && it.starts == true && it !in popular && !UNFINISHED.containsMatchIn(it.name + it.line) }
            .sortedByDescending { it.updated.orEmpty() }.take(SHORT_LIST)
    }

    /** Ones we chose first, then by [rank]. */
    fun inCategory(category: Int) = all.filter { it.category == category }.sortedWith(compareByDescending<Plugin> { it.inStarterSet }.then(byRank))

    /** Finds by name, short line, description, keywords, author and category. [within] is the category every one of them is in, whose name would match them all. */
    fun search(within: Int? = null) = TextSearch(
        if (within == null) all else inCategory(within),
        {
            val category = it.category?.takeIf { category -> category != within }?.let(StarterSet.categories::getOrNull).orEmpty()
            SearchText(it.name, it.line, (listOf(it.id, it.about, it.author) + it.keywords + category).joinToString(" "), it.id)
        },
        { (rank[it.id] ?: 0.0) + if (it.inStarterSet) 1.0 else 0.0 },
    )

    /**
     * The same with what is installed or changing by now, which the store's answer is soon behind on. Until the server
     * has listed what is installed, the store's own word on it stands.
     */
    fun following(plugins: Plugins): Catalog {
        if (plugins.isPending) return this
        val now = plugins.all.associateBy { it.id }
        // One the store doesn't list is here for as long as it is installed or changing.
        val listed = all.mapNotNull { offered ->
            val it = now[offered.id]
            if (offered.id in unlisted && it == null) null else offered.copy(installed = it?.installed, change = it?.change)
        }
        val ids = all.mapTo(mutableSetOf()) { it.id }
        val more = plugins.installed.filter { it.id !in ids }
        if (more.isEmpty()) return Catalog(listed, unlisted)
        val names = Collator.getInstance().apply { strength = Collator.PRIMARY }
        return Catalog((listed + more).sortedWith { a, b -> names.compare(a.name, b.name) }, unlisted + more.map { it.id })
    }

    /**
     * What the server installs first, without asking, by name: what [plugin] requires and isn't installed.
     *
     * @param detail the server's answer about the one plugin, which is what it goes by when it installs. The store's
     * list of everything says what a plugin requires only for a while after a search, and the answer about one plugin
     * leaves it out when npm couldn't be asked, so what either of them names counts.
     */
    fun comesAlong(plugin: Plugin, detail: JsonElement?, plugins: Plugins): List<String> {
        val installed = plugins.installed.mapTo(mutableSetOf()) { it.id }
        val required = detail["requires"].array.orEmpty().mapNotNull { required ->
            val id = required.string ?: required["name"].string
            // The server's word on what is installed only counts until it has listed that.
            id?.takeUnless { plugins.isPending && required["installed"].bool == true }
        }
        return (required + plugin.requires).distinct().filter { it !in installed }.map { id -> all.find { it.id == id }?.name ?: id }
    }

    companion object {
        /** For the question asked before installing, as the web's src/plugins/useInstallOf.ts words it. */
        fun alongWith(names: List<String>): String {
            val list = when (names.size) {
                0 -> return ""
                1 -> names[0]
                2 -> "${names[0]} and ${names[1]}"
                else -> names.dropLast(1).joinToString(", ") + ", and " + names.last()
            }
            return "It needs $list, which ${if (names.size > 1) "are" else "is"} installed with it."
        }

        /** How many a short list shows. */
        private const val SHORT_LIST = 12
        private val UNFINISHED = Regex("beta|experimental", RegexOption.IGNORE_CASE)
    }
}
