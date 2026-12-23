package io.openwaters.signalk

/**
 * The network to look for boats on. A boat's Wi-Fi often has no internet, and Android then sends everything over mobile
 * data, where no boat can be reached.
 */
class Networks<N> {
    /** The one Android gives every app. */
    var usual: N? = null

    /** Someone who turns on a VPN may be using it to reach the boat, and it carries what is nearby too. */
    var isPrivate = false

    /** Wi-Fi and Ethernet, with internet or without. */
    val nearby = linkedSetOf<N>()

    val best: N?
        get() = usual.takeIf { isPrivate || it in nearby } ?: nearby.firstOrNull() ?: usual
}
