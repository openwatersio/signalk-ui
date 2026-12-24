import { use, useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { AttemptContext } from './find'

interface DisclosureProps {
  title: ReactNode
  description?: ReactNode
  summary?: ReactNode
  defaultOpen?: boolean
  /** Opens it, such as when it holds what the address asks for. */
  forceOpen?: boolean
  /** Whether something inside needs fixing. Opens it, and opens it again each time saving finds it still does. */
  isWrong?: boolean
  children: ReactNode
}

/** A row in a card that opens to show more rows. What's inside isn't built until then, which keeps long forms quick. */
export function Disclosure({
  title,
  description,
  summary,
  defaultOpen = false,
  forceOpen = false,
  isWrong = false,
  children
}: DisclosureProps) {
  const id = useId()
  const [isOpen, setIsOpen] = useState(defaultOpen || forceOpen || isWrong)
  const isForced = forceOpen || isWrong
  const [wasForced, setWasForced] = useState(isForced)
  if (isForced !== wasForced) {
    setWasForced(isForced)
    if (isForced) setIsOpen(true)
  }
  const attempt = use(AttemptContext)
  const [lastAttempt, setLastAttempt] = useState(attempt)
  if (attempt !== lastAttempt) {
    setLastAttempt(attempt)
    if (isWrong) setIsOpen(true)
  }
  return (
    <div className="border-b last:border-b-0">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1 leading-snug font-medium break-words">{title}</span>
        <span className="flex-none text-sm text-muted-foreground">{summary}</span>
        <ChevronDown
          className={`size-5 flex-none text-muted-foreground/70 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen && (
        <div id={id} className="border-t bg-muted/25 pl-3">
          {description && <div className="px-4 pt-3 text-sm text-muted-foreground">{description}</div>}
          {children}
        </div>
      )}
    </div>
  )
}
