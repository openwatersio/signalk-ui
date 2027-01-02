/**
 * How long something that follows live data takes to get where it is going, in milliseconds. Live data is drawn every
 * 500, and what moves has to rest before then. As long as `duration-200`, which moves the bars.
 */
const DURATION = 200

const gliding = new Map<(share: number) => void, number>()
let frame = 0

/** One loop for everything that glides, which ends when nothing does. */
function draw(now: number) {
  for (const [each, start] of gliding) {
    // A frame's time can be a little before the moment the glide was asked for.
    const gone = Math.min(1, Math.max(0, (now - start) / DURATION))
    if (gone === 1) gliding.delete(each)
    each(1 - (1 - gone) ** 3)
  }
  frame = gliding.size ? requestAnimationFrame(draw) : 0
}

/** Calls `each` for every frame with how far along it is, and last with 1. Gives back what stops it. */
export function glide(each: (share: number) => void) {
  gliding.set(each, performance.now())
  if (!frame) frame = requestAnimationFrame(draw)
  return () => {
    gliding.delete(each)
    if (gliding.size) return
    cancelAnimationFrame(frame)
    frame = 0
  }
}

/** Whether something may move at all: someone is looking, and didn't ask for less motion. */
export const canMove = () => !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
