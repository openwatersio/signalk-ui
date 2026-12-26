import { useEffect, useMemo, useRef, useState } from 'react'
import {
  toErrorSchema,
  type ErrorSchema,
  type ErrorTransformer,
  type RJSFSchema,
  type RJSFValidationError,
  type UiSchema,
  type ValidatorType
} from '@rjsf/utils'

/** The form's id for the setting that an error is about. */
function idOf(error: RJSFValidationError) {
  let id = 'root'
  let at: Record<string, unknown> = toErrorSchema([error])
  for (;;) {
    const key = Object.keys(at).find((name) => name !== '__errors')
    if (key === undefined) return id
    id += `_${key}`
    at = at[key] as Record<string, unknown>
  }
}

interface Form {
  schema: RJSFSchema
  uiSchema?: UiSchema
  data: unknown
  validator: ValidatorType
  transformErrors: ErrorTransformer
}

/**
 * The errors of required settings that someone has left without filling in. The form gives every other error when it is
 * saved, since a setting nobody has reached yet isn't wrong.
 */
export function useLeftEmpty({ schema, uiSchema, data, validator, transformErrors }: Form) {
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const press = useRef({ isDown: false, waiting: [] as string[] })
  const add = (ids: string[]) =>
    setLeft((before) => (ids.every((id) => before.has(id)) ? before : new Set([...before, ...ids])))

  // An error makes the page longer. Showing it while the mouse is down would move the button from under it.
  useEffect(() => {
    const down = () => void (press.current.isDown = true)
    const up = () => {
      press.current.isDown = false
      // After the click that follows, which may forget them.
      setTimeout(() => add(press.current.waiting.splice(0)))
    }
    window.addEventListener('mousedown', down, true)
    window.addEventListener('mouseup', up, true)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('mouseup', up, true)
    }
  }, [])

  const errors = useMemo((): ErrorSchema | undefined => {
    if (!left.size) return
    const all = validator.validateFormData(data, schema, undefined, transformErrors, uiSchema).errors
    const empty = all.filter((error) => error.name === 'required' && left.has(idOf(error)))
    return empty.length ? toErrorSchema(empty) : undefined
  }, [left, data, schema, uiSchema, validator, transformErrors])

  return {
    errors,
    leave: (id: string) => (press.current.isDown ? void press.current.waiting.push(id) : add([id])),
    forget: () => {
      press.current.waiting = []
      setLeft(new Set())
    }
  }
}
