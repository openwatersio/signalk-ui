import type { ComponentProps, CSSProperties, ReactNode, Ref } from 'react'
import { cn } from 'cn'
import { ChevronRight, ExternalLink } from 'lucide-react'
import { Link } from 'react-router'

/** The white surface everything sits on. Rows inside it get dividers. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('overflow-hidden rounded-card bg-card text-card-foreground shadow-card', className)}
      {...props}
    />
  )
}

interface RowProps {
  title: ReactNode
  line?: ReactNode
  /** An icon or picture in front. */
  media?: ReactNode
  /** A switch, value or button at the end. */
  end?: ReactNode
  to?: string
  /** Goes along to the page at `to`, in its history entry. */
  state?: unknown
  /** As it goes to `to`, such as closing what it is in. */
  onOpen?: () => void
  /** Marks the row whose page is open beside the list. */
  current?: boolean
  /** A page outside this UI, such as the standard admin UI's. */
  href?: string
  /** A button of its own beside the link. The chevron comes after it. */
  action?: ReactNode
  /** Keeps the same elements while `action` comes and goes, for a button that is only sometimes there. */
  chevron?: boolean
  className?: string
  /** Names the control in `end`, so pressing anywhere on the row works it. */
  htmlFor?: string
  /** For a row that is dragged into another place. Only a row that is just text takes these two. */
  ref?: Ref<HTMLDivElement>
  style?: CSSProperties
}

/** One line in a card: a link when it has `to` or `href`, a label when it has `htmlFor`, otherwise just text. */
export function Row({
  title,
  line,
  media,
  end,
  to,
  state,
  onOpen,
  current,
  href,
  action,
  chevron,
  htmlFor,
  className,
  ref,
  style: placed
}: RowProps) {
  const content = (
    <>
      {media}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-medium">{title}</span>
        {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
      </span>
      {end && <span className="flex flex-none items-center gap-2 text-sm text-muted-foreground">{end}</span>}
      {href && <ExternalLink className="size-4 flex-none text-muted-foreground/70" />}
      {to && !action && !chevron && <ChevronRight className="size-5 flex-none text-muted-foreground/70" />}
    </>
  )
  const style = cn(
    'relative flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left',
    // Dividers start under the text, not under the icon.
    'not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border',
    media ? 'not-last:after:left-[72px]' : 'not-last:after:left-4',
    (to || href) &&
      'outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted',
    current && 'bg-muted hover:bg-muted',
    to &&
      (action || chevron) &&
      'has-[>a:focus-visible]:ring-3 has-[>a:focus-visible]:ring-ring/50 has-[>a:focus-visible]:ring-inset',
    className
  )
  // The same elements with and without an action, so one that comes or goes doesn't take the focus off the link.
  if (to && (action || chevron))
    return (
      // The link covers the whole row, and the button sits on top of it.
      <div className={style}>
        <Link
          to={to}
          state={state}
          onClick={onOpen}
          aria-current={current ? 'page' : undefined}
          className="flex min-w-0 flex-1 items-center gap-3 outline-none after:absolute after:inset-0"
        >
          {content}
        </Link>
        {action && <div className="relative z-10 flex-none">{action}</div>}
        <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
      </div>
    )
  if (to)
    return (
      <Link to={to} state={state} onClick={onOpen} aria-current={current ? 'page' : undefined} className={style}>
        {content}
      </Link>
    )
  if (href)
    return (
      <a href={href} className={style}>
        {content}
      </a>
    )
  if (htmlFor)
    return (
      <label htmlFor={htmlFor} className={style}>
        {content}
      </label>
    )
  return (
    <div ref={ref} style={placed} className={style}>
      {content}
    </div>
  )
}
