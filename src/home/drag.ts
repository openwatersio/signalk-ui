import { useEffect, useRef, useState } from 'react'
import { MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'

// As long as a phone's home screen asks for, and just short of the browser's own menu for a held link.
const HOLD_MS = 400
const SLIP_PX = 8

/**
 * What picks something on Home up. Outside editing it is held, which starts editing in the same press. While editing it
 * drags at once.
 */
export function useHold(isEditing: boolean, onEdit?: () => void) {
  // The press that started editing keeps the constraint it began with until it lets go.
  const [isFirstHold, setIsFirstHold] = useState(false)
  const isQuick = isEditing && !isFirstHold
  const hold = { delay: HOLD_MS, tolerance: SLIP_PX }
  // Outside editing a press has to stay a moment before it drags, so a touch still opens the app and a swipe still
  // scrolls. While editing an app follows the finger as soon as it moves, the way a home screen does, and the page
  // scrolls from the space above and below them or when an app is dragged to its edge.
  const move6 = { distance: 6 }
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: isQuick ? move6 : hold }),
    useSensor(TouchSensor, { activationConstraint: isQuick ? move6 : hold })
  )
  const droppedRef = useSuppressedClick()
  return {
    sensors,
    pickUp: () => {
      droppedRef.current = true
      if (isEditing) return
      setIsFirstHold(true)
      onEdit?.()
    },
    letGo: () => {
      setIsFirstHold(false)
      // A drop's click comes right behind it. A drag that ends without one must not take a later click, such as Enter
      // on a button, which no press comes before.
      setTimeout(() => (droppedRef.current = false), 100)
    }
  }
}

/**
 * Letting go of a dragged app is also a click on it, which would open it. The drag library stops that click from
 * reaching the page but not from following the link, so it is stopped here, before anything else hears it.
 */
function useSuppressedClick() {
  const dropped = useRef(false)
  useEffect(() => {
    const onClick = (event: Event) => {
      if (!dropped.current) return
      dropped.current = false
      event.preventDefault()
      event.stopPropagation()
    }
    // A drag can end without a click, and the next press is then a new one.
    const onDown = () => (dropped.current = false)
    addEventListener('click', onClick, true)
    addEventListener('pointerdown', onDown, true)
    return () => {
      removeEventListener('click', onClick, true)
      removeEventListener('pointerdown', onDown, true)
    }
  }, [])
  return dropped
}
