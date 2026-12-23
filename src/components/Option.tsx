import type { ReactNode } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'

interface OptionProps {
  title: string
  line?: ReactNode
  /** A page about this choice, opened by a chevron beside it, apart from choosing it. */
  to?: string
  /** What the chevron opens, such as "Units in Metric". */
  toLabel?: string
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
}

const divider =
  'relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border'
const pressable =
  'outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted'

/** One choice in a `radiogroup` card: a title, a line under it, a check when chosen, and a link to more if it has one. */
export function Option({ title, line, to, toLabel, isChosen, isDisabled, onChoose }: OptionProps) {
  const choice = (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      disabled={isDisabled}
      onClick={onChoose}
      className={`flex min-h-14 w-full min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left disabled:cursor-default disabled:hover:bg-transparent ${pressable} ${to ? '' : `pr-4 ${divider}`}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-medium">{title}</span>
        {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
      </span>
      {isChosen && <Check className="size-5 flex-none text-primary" />}
    </button>
  )
  if (!to) return choice
  return (
    <div className={`flex items-stretch ${divider}`}>
      {choice}
      <Link
        to={to}
        aria-label={toLabel ?? `More about ${title}`}
        className={`flex w-12 flex-none items-center justify-center text-muted-foreground/70 hover:text-foreground ${pressable}`}
      >
        <ChevronRight className="size-5" />
      </Link>
    </div>
  )
}
