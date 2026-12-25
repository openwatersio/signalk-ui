package io.openwaters.signalk.alerts

/** Which alerts are up when there are more than Android takes from one app. The most urgent are, and the rest wait for room. */
class Room<U : Comparable<U>>(private val most: Int) {
    private val up = linkedMapOf<String, U>()
    private val waiting = linkedMapOf<String, U>()

    /** One wants to go up. Says whether it may, and calls [makeWay] with one that has to come down for it. */
    fun enter(tag: String, urgency: U, isAlwaysIn: Boolean = false, makeWay: (String) -> Unit = {}): Boolean {
        if (tag !in up && up.size >= most) {
            val least = up.entries.minBy { it.value }
            if (least.value < urgency) {
                up.remove(least.key)
                waiting[least.key] = least.value
                makeWay(least.key)
            } else if (!isAlwaysIn) {
                waiting[tag] = urgency
                return false
            }
        }
        waiting.remove(tag)
        up[tag] = urgency
        return true
    }

    /** It ended, or someone stopped it. */
    fun leave(tag: String) {
        up.remove(tag)
        waiting.remove(tag)
    }

    /** The one to put up now that there is room, or that one less urgent is up, if any waits. */
    fun next(): String? {
        val next = waiting.entries.maxByOrNull { it.value } ?: return null
        return next.key.takeIf { up.size < most || up.values.min() < next.value }
    }
}
