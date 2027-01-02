import { useEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react'

/** How far from the screen's edge a swipe is the browser's or the device's own, which goes back. */
const EDGE_PX = 24
/** How far a finger goes before it is a swipe, and no longer a tap or a scroll. */
const STARTS_PX = 10
/** How wide the button is that a short swipe leaves in view. */
const BUTTON_PX = 96

interface Finger {
  x: number
  y: number
  /** How far aside the row was already. */
  from: number
  /** How far it is now. A finger can lift before a move has been drawn. */
  aside: number
  isSwiping: boolean
}

/**
 * Moves a row aside with a finger going left. A short swipe leaves the button behind it in view, and one past half the
 * row does what the button does when the finger lifts. `of` tells what the row shows from what it shows next: a swipe
 * under way and a button in view end when it changes.
 */
export function useSwipe({
  isOff,
  of,
  onWhole
}: {
  isOff: boolean
  of?: string
  /** Tells whether it began. The row goes back when it didn't. */
  onWhole: () => boolean
}) {
  const row = useRef<HTMLDivElement>(null)
  const finger = useRef<Finger>(undefined)
  const [aside, setAside] = useState(0)
  const [isHeld, setIsHeld] = useState(false)
  // What `of` names can change under the finger, and the swipe was for what it was before.
  const [swiped, setSwiped] = useState(of)
  const isOther = swiped !== of
  if (isOther) setSwiped(of)
  // Such as when it gets worse and waits for someone again, under the finger or not.
  if ((isOff || isOther) && aside) setAside(0)
  if ((isOff || isOther) && isHeld) setIsHeld(false)
  // It may be acknowledged again before the finger lifts. None lands while it is off.
  useEffect(() => {
    finger.current = undefined
  }, [isOff, of])

  const close = () => setAside(0)
  const isOpen = aside > 0
  useEffect(() => {
    if (!isOpen) return
    const onTouch = (event: PointerEvent) => {
      if (row.current?.contains(event.target as Node)) return
      finger.current = undefined
      setIsHeld(false)
      setAside(0)
    }
    document.addEventListener('pointerdown', onTouch)
    return () => document.removeEventListener('pointerdown', onTouch)
  }, [isOpen])

  const letGo = (rest: (aside: number, width: number) => number) => {
    const held = finger.current
    finger.current = undefined
    setIsHeld(false)
    if (held?.isSwiping) setAside(rest(held.aside, row.current!.offsetWidth))
  }
  return {
    aside,
    isHeld,
    close,
    row: {
      ref: row,
      onTouchStart: ({ touches }: TouchEvent) => {
        const { clientX: x, clientY: y } = touches[0]!
        if (touches.length > 1) return letGo(() => 0)
        const isOurs = !isOff && x >= EDGE_PX && x <= innerWidth - EDGE_PX
        finger.current = isOurs ? { x, y, from: aside, aside, isSwiping: false } : undefined
      },
      onTouchMove: ({ touches }: TouchEvent) => {
        const held = finger.current
        if (!held || isOff) return
        // Wherever it landed. This one may be on its way to something else by now.
        if (touches.length > 1) return letGo(() => 0)
        const left = held.x - touches[0]!.clientX
        const down = Math.abs(touches[0]!.clientY - held.y)
        if (!held.isSwiping) {
          if (Math.max(Math.abs(left), down) < STARTS_PX) return
          // It counts by the way it went first.
          if (Math.abs(left) <= 2 * down) return void (finger.current = undefined)
          held.isSwiping = true
          setIsHeld(true)
        }
        held.aside = Math.min(Math.max(held.from + left, 0), row.current!.offsetWidth)
        setAside(held.aside)
      },
      onTouchEnd: () =>
        letGo((aside, width) => {
          if (isOff) return 0
          if (aside > width / 2) return onWhole() ? width : 0
          return aside > BUTTON_PX / 2 ? BUTTON_PX : 0
        }),
      onTouchCancel: () => letGo(() => 0),
      /** While it is aside, a tap on what is left of it puts it back. */
      onClickCapture: (event: MouseEvent) => {
        if (!isOpen || (event.target as Element).closest('[data-behind]')) return
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }
  }
}
