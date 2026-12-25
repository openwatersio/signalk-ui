import { createPortal } from 'react-dom'
import { CircleAlert, CircleCheck, TriangleAlert, X } from 'lucide-react'
import { toast, useSonner } from 'sonner'
import { Leaving } from '@/components/Leaving'
import { Spinner } from '@/components/Message'
import { Button } from '@/components/ui/button'

const LEAVES_MS = 4000
/** What went wrong matters most, and what is still going on least, since it is still there when the rest has left. */
const URGENCY: Record<string, number> = { error: 3, warning: 2, loading: 0 }
type Message = ReturnType<typeof useSonner>['toasts'][number]
const urgencyOf = ({ type }: Message) => URGENCY[type ?? ''] ?? 1

/** Saying the same thing twice is one thing to say. */
const wordsOf = ({ id, type, title, description }: Message) =>
  typeof title === 'string' ? JSON.stringify([type, title, description]) : String(id)

/**
 * What someone wouldn’t expect of what they just did, such as "Couldn’t save". Several share one toast, which shows the
 * most urgent and how many more there are, and then the rest in turn. Any page says one with `toast` from sonner, and
 * this draws them in its place, since sonner stacks them and lets a newer one hide an error.
 */
export function PassingMessages() {
  // The newest comes first, and sorting keeps that order among those as urgent.
  const messages = useSonner().toasts.toSorted((a, b) => urgencyOf(b) - urgencyOf(a))
  const [first] = messages
  const more = new Set(messages.map(wordsOf)).size - 1
  // Only what was shown leaves, and the next takes its place, so none goes unread.
  const leave = () => {
    for (const message of messages) if (wordsOf(message) === wordsOf(first!)) toast.dismiss(message.id)
  }
  return createPortal(
    <section
      aria-label="Messages"
      aria-live="polite"
      // Below the bars over every page and what has just arrived in Notifications, and over dialogs.
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+1rem+var(--bars,0px)+var(--arrivals,0px))] z-[55] mx-auto w-[calc(100%-2rem)] max-w-md md:top-[calc(env(safe-area-inset-top)+1.5rem+var(--bars,0px)+var(--arrivals,0px))]"
    >
      {first &&
        (first.type === 'loading' ? (
          <Passing message={first} more={more} onClose={leave} />
        ) : (
          <Leaving key={first.id} names={wordsOf(first)} ms={LEAVES_MS} onLeave={leave}>
            <Passing message={first} more={more} onClose={leave} />
          </Leaving>
        ))}
    </section>,
    document.body
  )
}

function Passing({ message, more, onClose }: { message: Message; more: number; onClose: () => void }) {
  const { type, title, description } = message
  return (
    <div
      data-message
      className="pointer-events-auto relative animate-in rounded-card border bg-popover p-4 text-popover-foreground shadow-lg duration-200 fade-in-0 slide-in-from-top-4 motion-reduce:animate-none"
    >
      <div className="flex items-start gap-3">
        <Icon type={type} />
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-medium">{typeof title === 'function' ? title() : title}</p>
          {description && (
            <p className="text-sm leading-snug text-muted-foreground">
              {typeof description === 'function' ? description() : description}
            </p>
          )}
          {more > 0 && <p className="text-sm leading-snug font-medium text-muted-foreground">and {more} more</p>}
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" className="relative -m-2.5" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>
    </div>
  )
}

function Icon({ type }: Pick<Message, 'type'>) {
  if (type === 'error') return <CircleAlert className="size-6 flex-none text-destructive" />
  if (type === 'warning') return <TriangleAlert className="size-6 flex-none text-primary" />
  if (type === 'loading') return <Spinner className="size-6 flex-none" />
  return <CircleCheck className="size-6 flex-none text-primary" />
}
