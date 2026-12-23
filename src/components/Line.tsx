import { useId, type ReactNode } from 'react'

/** What a control in a row looks like: no box of its own, and its words against the row's far edge. */
export const BARE =
  'h-9 border-transparent bg-transparent text-right shadow-none hover:bg-muted focus-visible:bg-muted dark:bg-transparent'

/** One row of a form: what it sets, and the control that sets it. */
export function Line({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
      <label htmlFor={id} className="flex-none font-medium">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">{children(id)}</div>
    </div>
  )
}
