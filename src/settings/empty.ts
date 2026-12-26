import { createContext, use, useEffect, useMemo, useRef, useState } from 'react'
import type { ErrorTransformer } from '@rjsf/utils'

interface Empty {
  /** Goes up when a change is canceled, and what was left before that no longer counts. */
  round: number
  /** What the form says about a required setting that isn't there. */
  say: (name: string) => string
  /** Runs it now, or after the click when the mouse is down. */
  afterClick: (run: () => void) => void
}

export const EmptyContext = createContext<Empty>({ round: 0, say: () => 'Required', afterClick: (run) => run() })
/** For a control: whether its setting says that it's empty, and what a menu calls when it closes. */
export const FieldContext = createContext({ isEmpty: false, leave: () => {} })

/** For the form, which gives every other error when it is saved. */
export function useEmpty(transformErrors?: ErrorTransformer) {
  const [round, setRound] = useState(0)
  const press = useRef({ isDown: false, waiting: [] as (() => void)[] })

  // An error makes the page longer. Showing it while the mouse is down would move the button from under it.
  useEffect(() => {
    const down = () => void (press.current.isDown = true)
    const up = () => {
      press.current.isDown = false
      const runs = press.current.waiting.splice(0)
      if (runs.length) setTimeout(() => runs.forEach((run) => run()))
    }
    window.addEventListener('mousedown', down, true)
    window.addEventListener('mouseup', up, true)
    // The mouse can come up where the page doesn't hear of it, such as outside the window.
    window.addEventListener('keydown', up, true)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('mouseup', up, true)
      window.removeEventListener('keydown', up, true)
    }
  }, [])

  const empty = useMemo(
    (): Empty => ({
      round,
      say: (name) => {
        const error = { name: 'required', params: { missingProperty: name }, message: 'Required', stack: '' }
        return transformErrors?.([error])[0]?.message ?? error.message
      },
      afterClick: (run) => (press.current.isDown ? void press.current.waiting.push(run) : run())
    }),
    [round, transformErrors]
  )
  return { empty, forget: () => setRound((n) => n + 1) }
}

/** For one setting: what to say once someone has left it empty, and what to call when the focus leaves it. */
export function useLeftEmpty(name: string, isRequired: boolean, isEmpty: boolean) {
  const { round, say, afterClick } = use(EmptyContext)
  const [left, setLeft] = useState<number>()
  return {
    message: isRequired && isEmpty && left === round ? say(name) : undefined,
    // One that wasn't required yet says nothing when another choice makes it so.
    leave: () => {
      if (isRequired) afterClick(() => setLeft(round))
    }
  }
}
