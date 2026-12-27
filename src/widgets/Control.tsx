import { useContext, useEffect, useRef, useState, type MouseEvent } from 'react'
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { toast } from 'sonner'
import { putValue } from '@/server/put'
import { queries } from '@/server/queries'
import type { Drawing } from './Body'
import type { Part } from './tree'

/** What a switch writes when it is off and when it is on. */
const valuesOf = (part: Part): [off: unknown, on: unknown] =>
  Array.isArray(part.values) && part.values.length === 2 ? (part.values as [unknown, unknown]) : [false, true]

const NOWHERE = new QueryClient()

/**
 * Whether the server lets this person change anything on the boat. A widget is also drawn as a picture of itself,
 * away from any server, and there the question has no answer.
 */
function useCanWrite() {
  const client = useContext(QueryClientContext)
  const { data: login } = useQuery({ ...queries.login, enabled: !!client }, client ?? NOWHERE)
  if (!client) return undefined
  return !!login && (!login.authenticationRequired || login.userLevel === 'admin' || login.userLevel === 'readwrite')
}

/** While tiles are being arranged, the tile itself is the button, and a press on it is the start of a drag. */
const isArranging = (element: Element) => !!element.closest('[aria-haspopup="menu"]')

/**
 * A switch that sets a value on the boat, with the word for how it stands. It shows what the boat reports and never
 * what was last pressed: after a touch it is drawn between the two until the value changes or the write is over. See
 * "Controls" in docs/specs/widgets.md.
 */
export function Switch({ part, drawing }: { part: Part; drawing: Drawing }) {
  const slot = typeof part.value === 'string' ? drawing.slots[part.value] : undefined
  const canWrite = useCanWrite()
  const [off, on] = valuesOf(part)
  const raw = slot?.raw
  // Signal K sends nothing in place of a value it stopped hearing, so what it last was is only known from before.
  const last = useRef<unknown>(undefined)
  if (raw === on || raw === off) last.current = raw
  const known = raw === on || raw === off ? raw : slot?.isStale ? last.current : undefined
  const isOn = known === on
  const isUnknown = known === undefined
  // What the boat reported when the write was asked for. Anything else since is the answer.
  const [asked, setAsked] = useState<{ from: unknown }>()
  const going = useRef<AbortController>(undefined)
  const isWaiting = !!asked && asked.from === raw
  if (asked && !isWaiting) setAsked(undefined)
  // Nobody is left to tell how it went.
  useEffect(() => () => going.current?.abort(), [])
  useEffect(() => {
    if (!isWaiting) going.current?.abort()
  }, [isWaiting])
  if (!slot?.path) return null
  const { path } = slot

  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (isArranging(event.currentTarget)) return
    // The tile around it opens the value in Data, which a touch meant for the switch never does.
    event.preventDefault()
    event.stopPropagation()
    if (!canWrite || isWaiting) return
    // With nothing known of it, off is the one that can be needed: a pump may have to stop when its sensor goes quiet.
    const control = new AbortController()
    going.current = control
    setAsked({ from: raw })
    putValue(path, isOn || isUnknown ? off : on, control.signal)
      .catch((problem: Error) => {
        if (control.signal.aborted) return
        toast.error('Couldn’t change it', { description: problem.message || undefined })
      })
      .finally(() => {
        if (going.current === control) setAsked(undefined)
      })
  }

  const isWide = drawing.size === '2x1'
  const isSmall = drawing.size === '1x1'
  return (
    <span
      style={{ flex: `${typeof part.grow === 'number' ? part.grow : 1} 1 0` }}
      className={cn(
        'flex min-h-0 min-w-0',
        isWide ? 'items-center justify-between gap-2' : 'flex-col justify-end gap-2'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'min-w-0 leading-tight font-semibold',
          isSmall ? 'text-lg' : 'text-3xl',
          // Its last position is all that is known of it.
          slot.isStale && (isSmall ? 'text-sm' : isWide ? 'text-lg' : 'text-xl'),
          isWaiting && 'opacity-55'
        )}
      >
        {slot.isStale ? 'Not heard lately' : slot.text}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={isUnknown ? 'mixed' : isOn}
        aria-label={slot.name}
        aria-busy={isWaiting || undefined}
        aria-disabled={canWrite === false || undefined}
        data-waiting={isWaiting || undefined}
        onClick={press}
        className={cn(
          // Wider and taller to a finger than it is drawn, so a touch near it is not a touch on the tile.
          'relative flex-none rounded-full outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:ring-3 focus-visible:ring-ring/50',
          'transition-colors motion-reduce:transition-none [[aria-haspopup=menu]_&]:pointer-events-none',
          isSmall ? 'h-7 w-12' : 'h-10 w-[4.5rem]',
          isOn && !isWaiting ? 'bg-primary' : 'bg-muted-foreground/35',
          isWaiting && 'outline-2 outline-offset-2 outline-muted-foreground outline-dashed',
          canWrite === false && 'cursor-not-allowed opacity-50'
        )}
      >
        <span
          className={cn(
            'pointer-events-none absolute top-0.5 left-0.5 block rounded-full bg-background transition-transform motion-reduce:transition-none dark:bg-foreground',
            isSmall ? 'size-6' : 'size-9',
            isWaiting || isUnknown
              ? isSmall
                ? 'translate-x-2.5'
                : 'translate-x-4'
              : isOn &&
                  (isSmall ? 'translate-x-5 dark:bg-primary-foreground' : 'translate-x-8 dark:bg-primary-foreground')
          )}
        />
      </button>
    </span>
  )
}
