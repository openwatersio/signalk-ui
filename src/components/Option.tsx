import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

interface OptionProps {
  title: string
  line?: ReactNode
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
}

/** One choice in a `radiogroup` card: a title, a line under it, and a check when chosen. */
export function Option({ title, line, isChosen, isDisabled, onChoose }: OptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      disabled={isDisabled}
      onClick={onChoose}
      className="relative flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-medium">{title}</span>
        {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
      </span>
      {isChosen && <Check className="size-5 flex-none text-primary" />}
    </button>
  )
}
