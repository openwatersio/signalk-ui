import { useContext, useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { toast } from 'sonner'
import { putValue } from '@/server/put'
import { queries } from '@/server/queries'
import type { Drawing } from './Body'
import type { SlotData } from './slots'
import type { Part } from './tree'

const NOWHERE = new QueryClient()

/**
 * Whether the server lets this person change anything on the boat, as `useCanWrite` says it. A widget is also drawn
 * away from any server, in the gallery, and there the question has no answer.
 */
function useMayWrite() {
  const client = useContext(QueryClientContext)
  const { data: login } = useQuery({ ...queries.login, enabled: !!client }, client ?? NOWHERE)
  if (!client) return undefined
  return !!login && (!login.authenticationRequired || login.userLevel === 'admin' || login.userLevel === 'readwrite')
}

/** While tiles are being arranged, the tile itself is the button, and a press on it is the start of a drag. */
const isArranging = (element: Element) => !!element.closest('[aria-haspopup="menu"]')

/** How long a write that worked waits for the boat to report it. Updates reach the page in batches. */
export const REPORT_WAIT_MS = 3000

/**
 * A switch that sets a value on the boat, with the word for how it stands. A touch moves it at once, drawn fainter
 * until the boat reports what was asked for, and it goes back when the write fails or the boat never says so. See
 * "Controls" in docs/specs/widgets.md.
 */
export function Switch({ part, drawing }: { part: Part; drawing: Drawing }) {
  const slot = typeof part.value === 'string' ? drawing.slots[part.value] : undefined
  if (!slot?.path) return null
  // What was asked of one path, or seen of it, says nothing about another.
  return (
    <Control key={`${slot.path} ${slot.source ?? ''}`} slot={slot} path={slot.path} part={part} drawing={drawing} />
  )
}

interface ControlProps {
  slot: SlotData
  path: string
  part: Part
  drawing: Drawing
}

function Control({ slot, path, part, drawing }: ControlProps) {
  const mayWrite = useMayWrite()
  const word = useId()
  const { raw } = slot
  const isOn = raw === true
  // A value the server stopped hearing can come without what it last was.
  const isUnknown = typeof raw !== 'boolean'
  // What was asked for. The boat reporting it is the answer, and nothing else is.
  const [asked, setAsked] = useState<{ to: boolean }>()
  const going = useRef<AbortController>(undefined)
  const giveUp = useRef<ReturnType<typeof setTimeout>>(undefined)
  // What a value last was is no report of it.
  const isWaiting = !!asked && (slot.isStale || asked.to !== raw)
  if (asked && !isWaiting) setAsked(undefined)
  // Nobody is left to tell how it went.
  useEffect(
    () => () => {
      going.current?.abort()
      clearTimeout(giveUp.current)
    },
    []
  )
  // Something has to take the write, and a value that is neither on nor off can only be one the server lost.
  const isUsable = mayWrite !== false && slot.isWritable && (!isUnknown || (slot.isStale && raw == null))

  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (isArranging(event.currentTarget)) return
    // The tile around it opens the value in Data, which a touch meant for the switch never does.
    event.preventDefault()
    event.stopPropagation()
    if (!mayWrite || !isUsable || isWaiting) return
    // With nothing known of it, off is the one that can be needed: a pump may have to stop when its sensor goes quiet.
    const to = !(isOn || isUnknown)
    const control = new AbortController()
    going.current = control
    clearTimeout(giveUp.current)
    setAsked({ to })
    const isLatest = () => going.current === control
    putValue(path, to, control.signal).then(
      () => {
        // It worked, and the report of it is on its way. Something that never reports isn't waited on for good.
        if (isLatest()) giveUp.current = setTimeout(() => isLatest() && setAsked(undefined), REPORT_WAIT_MS)
      },
      (problem: Error) => {
        if (control.signal.aborted) return
        toast.error('Couldn’t change it', { description: problem.message || undefined })
        if (isLatest()) setAsked(undefined)
      }
    )
  }

  const isWide = drawing.size === '2x1'
  const isSmall = drawing.size === '1x1'
  // A touch moves it at once, drawn fainter until the boat says the same. A write that fails puts it back.
  const isShownOn = asked ? asked.to : isOn
  const isBetween = isUnknown && !asked
  return (
    <span
      style={{ flex: `${typeof part.grow === 'number' ? part.grow : 1} 1 0` }}
      className={cn(
        'flex min-h-0 min-w-0',
        isWide ? 'items-center justify-between gap-2' : 'flex-col justify-end gap-2'
      )}
    >
      <span
        id={word}
        className={cn(
          'min-w-0 leading-tight font-semibold',
          isSmall ? 'text-lg' : 'text-3xl',
          // The words are longer than the one they stand in for.
          slot.isStale && !asked && (isSmall ? 'text-sm' : isWide ? 'text-lg' : 'text-xl'),
          isWaiting && 'opacity-55'
        )}
      >
        {asked ? (asked.to ? 'On' : 'Off') : slot.isStale ? 'Not heard lately' : slot.text}
      </span>
      <button
        type="button"
        role="switch"
        // What the boat reports, whatever is drawn while a write is on its way.
        aria-checked={isOn}
        aria-label={slot.name}
        // A switch is on or off to a screen reader, so the word beside it says when it is neither.
        aria-describedby={word}
        aria-busy={isWaiting || undefined}
        aria-disabled={!isUsable || undefined}
        data-shows={isBetween ? undefined : isShownOn ? 'on' : 'off'}
        onClick={press}
        className={cn(
          // Wider and taller to a finger than it is drawn, so a touch near it is not a touch on the tile.
          'relative flex-none rounded-full outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:ring-3 focus-visible:ring-ring/50',
          'transition-[background-color,opacity] motion-reduce:transition-none [[aria-haspopup=menu]_&]:pointer-events-none',
          isSmall ? 'h-7 w-12' : 'h-10 w-[4.5rem]',
          // Signal K's blue in every look. Over Home's photo the look's own blue is white, so the photo names one.
          isShownOn && !isBetween ? 'bg-(--switch-on,var(--logo-ink))' : 'bg-muted-foreground/35',
          isWaiting && 'opacity-60',
          !isUsable && 'cursor-not-allowed opacity-50'
        )}
      >
        <span
          className={cn(
            'pointer-events-none absolute top-0.5 left-0.5 block rounded-full transition-transform motion-reduce:transition-none',
            isSmall ? 'size-6' : 'size-9',
            isBetween
              ? isSmall
                ? 'translate-x-2.5'
                : 'translate-x-4'
              : isShownOn && (isSmall ? 'translate-x-5' : 'translate-x-8'),
            // Light in every look but Night, which has no light color: over Home's photo the page's own color is clear,
            // so the thumb takes the words' color there.
            'bg-background in-data-photo:bg-foreground dark:bg-foreground',
            isShownOn && !isBetween && '[[data-theme=night]_&]:bg-primary-foreground'
          )}
        />
      </button>
    </span>
  )
}
