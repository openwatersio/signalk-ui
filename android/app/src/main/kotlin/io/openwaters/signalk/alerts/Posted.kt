package io.openwaters.signalk.alerts

/**
 * What was handed to Android and hasn't been seen up yet. When an app posts many at once, Android drops changes to those
 * that are up without a word. One that was taken down to come back louder would then be gone.
 */
class Posted<T> {
    private class One<T>(val what: T, val at: Long, val tries: Int)
    private val waiting = mutableMapOf<String, One<T>>()
    /** Those that Android never took. */
    private val refused = mutableSetOf<String>()

    val isEmpty get() = waiting.isEmpty()

    /** One is about to be posted, at a time by the phone's clock. */
    fun add(tag: String, what: T, at: Long) {
        refused -= tag
        waiting[tag] = One(what, at, tries = 1)
    }

    /** One is about to be posted once more as it was, which gives it no more tries. */
    fun again(tag: String, what: T, at: Long) {
        waiting[tag] = One(what, at, waiting[tag]?.tries ?: 1)
    }

    /** Whether one has waited long enough to be up at [now] and hasn't been seen, so Android may have dropped it. */
    fun isInDoubt(tag: String, now: Long) = tag in refused || waiting[tag]?.let { now - it.at >= USUAL_WAIT } == true

    /** Whether Android never took the last post of one, however often it was tried. An older one can still be up. */
    fun isRefused(tag: String) = tag in refused

    /** It ended, or someone stopped it. */
    fun ended(tag: String) {
        refused -= tag
        waiting.remove(tag)
    }

    /** Those to post again at [now], given when Android last took each that is up. Gives up on one it never takes, with a call to [giveUp]. */
    fun dropped(taken: Map<String, Long>, now: Long, giveUp: (String) -> Unit = {}): Map<String, T> {
        waiting.entries.removeAll { (tag, one) -> (taken[tag] ?: Long.MIN_VALUE) >= one.at }
        val never = waiting.filterValues { it.tries == MOST_TRIES }.keys.toSet()
        refused += never
        waiting.keys -= never
        never.forEach(giveUp)
        waiting.replaceAll { _, one -> One(one.what, now, one.tries + 1) }
        return waiting.mapValues { it.value.what }
    }

    companion object {
        const val MOST_TRIES = 5
        /** Android shows one within a fraction of this. */
        const val USUAL_WAIT = 500L
    }
}
