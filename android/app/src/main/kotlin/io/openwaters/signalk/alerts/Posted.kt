package io.openwaters.signalk.alerts

/**
 * What was handed to Android and hasn't been seen up yet. When an app posts many at once, Android drops changes to those
 * that are up without a word. One that was taken down to come back louder would then be gone.
 */
class Posted<T> {
    private class One<T>(val what: T, val at: Long, val tries: Int)
    private val waiting = mutableMapOf<String, One<T>>()

    val isEmpty get() = waiting.isEmpty()

    /** One is about to be posted, at a time by the phone's clock. */
    fun add(tag: String, what: T, at: Long) {
        waiting[tag] = One(what, at, tries = 1)
    }

    /** One is about to be posted once more as it was, which gives it no more tries. */
    fun again(tag: String, what: T, at: Long) {
        waiting[tag] = One(what, at, waiting[tag]?.tries ?: 1)
    }

    /** It ended, or someone stopped it. */
    fun ended(tag: String) {
        waiting.remove(tag)
    }

    /** Those to post again at [now], given when Android last took each that is up. Gives up on one it never takes. */
    fun dropped(taken: Map<String, Long>, now: Long): Map<String, T> {
        waiting.entries.removeAll { (tag, one) -> (taken[tag] ?: Long.MIN_VALUE) >= one.at || one.tries == MOST_TRIES }
        waiting.replaceAll { _, one -> One(one.what, now, one.tries + 1) }
        return waiting.mapValues { it.value.what }
    }

    companion object {
        const val MOST_TRIES = 5
    }
}
