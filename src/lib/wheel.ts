// How far a scroll travels before it counts as a turn, and how long it must be still before the next one does. A
// trackpad keeps scrolling after the fingers lift, and that coasting is still the same turn.
const SCROLL_PX = 48
const SCROLL_REST_MS = 140

/** Turns a wheel's or trackpad's stream of events into one step each time someone scrolls. */
export function createWheelSteps() {
  let distance = 0
  let isTurned = false
  let rest: ReturnType<typeof setTimeout> | undefined
  return {
    /** The step this much more scrolling makes, which is 0 until it has gone far enough and after it has counted. */
    step(delta: number, mode: number): 1 | -1 | 0 {
      clearTimeout(rest)
      rest = setTimeout(() => {
        distance = 0
        isTurned = false
      }, SCROLL_REST_MS)
      if (isTurned) return 0
      distance += mode === WheelEvent.DOM_DELTA_PIXEL ? delta : delta * SCROLL_PX
      if (Math.abs(distance) < SCROLL_PX) return 0
      isTurned = true
      return distance > 0 ? 1 : -1
    },
    stop: () => clearTimeout(rest)
  }
}
