import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Long enough to read two lines from across the cabin. */
const LEAVES_MS = 8000

interface LeavingProps {
  /** What it shows. The time is counted again whenever this changes. */
  names: string
  ms?: number
  onLeave: () => void
  children: ReactNode
}

/** Leaves after a while, but not while someone is on it or looking elsewhere. */
export function Leaving({ names, ms = LEAVES_MS, onLeave, children }: LeavingProps) {
  const [isPointedAt, setIsPointedAt] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [isHidden, setIsHidden] = useState(document.hidden)
  const leave = useRef(onLeave)
  useEffect(() => void (leave.current = onLeave))
  useEffect(() => {
    const look = () => setIsHidden(document.hidden)
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  const isHeld = isPointedAt || isFocused || isHidden
  useEffect(() => {
    if (isHeld) return
    const timer = setTimeout(() => leave.current(), ms)
    return () => clearTimeout(timer)
  }, [names, ms, isHeld])
  return (
    <div
      onPointerEnter={(event) => event.pointerType === 'mouse' && setIsPointedAt(true)}
      onPointerLeave={() => setIsPointedAt(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
    >
      {children}
    </div>
  )
}
