import { useState, type RefObject } from 'react'
import { cn } from 'cn'
import { pageName } from './layout'
import type { LayoutPage } from './model'
import { IconChoice } from './PageIcon'

interface NamingProps {
  page: LayoutPage
  index: number
  /** Only what was changed, so a name or icon this version can't show stays as it was saved. */
  onChange: (change: { name?: string; icon?: string }) => void
  field: RefObject<HTMLInputElement | null>
  /** In the page bar, where a page that fills the screen has its heading. */
  isInBar?: boolean
}

/** A dashboard's heading while it is edited: its icon and its name, each changed where it is. */
export function Naming({ page, index, onChange, field, isInBar }: NamingProps) {
  // What is typed is kept as typed. The saved name is trimmed, and would take a space away as it is typed.
  const [typed, setTyped] = useState(typeof page.name === 'string' ? page.name : '')
  // A dashboard that is moved gets the name it had by its place.
  const saved = typeof page.name === 'string' ? page.name : ''
  const value = typed.trim() === saved.trim() ? typed : saved
  return (
    // As tall as the heading it stands in for, which the field is taller than, so nothing under it moves.
    <h1
      aria-label={pageName(page, index)}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2',
        !isInBar && 'h-[1.25em] text-[26px] font-bold tracking-tight @2xl:text-3xl'
      )}
    >
      <IconChoice page={page} index={index} onChange={(icon) => onChange({ icon })} />
      <input
        ref={field}
        aria-label="Dashboard name"
        value={value}
        placeholder={pageName(undefined, index)}
        maxLength={40}
        autoComplete="off"
        enterKeyHint="done"
        className={cn(
          'h-10 w-full max-w-md min-w-0 rounded-xl bg-muted px-2 sm:px-3 outline-none placeholder:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
          isInBar && 'text-lg font-semibold'
        )}
        onChange={(event) => {
          setTyped(event.target.value)
          onChange({ name: event.target.value })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </h1>
  )
}
