import type { ComponentProps, ReactNode } from 'react'
import { cn } from 'cn'
import { ChevronRight } from 'lucide-react'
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
  /** A button of its own beside the link. */
  action?: ReactNode
  className?: string
  /** Names the control in `end`, so pressing anywhere on the row works it. */
  htmlFor?: string
}

/** One line in a card: a link when it has `to`, a label when it has `htmlFor`, otherwise just text. */
export function Row({ title, line, media, end, to, action, htmlFor, className }: RowProps) {
  const content = (
    <>
      {media}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-medium">{title}</span>
        {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
      </span>
      {end && <span className="flex flex-none items-center gap-2 text-sm text-muted-foreground">{end}</span>}
      {to && !action && <ChevronRight className="size-5 flex-none text-muted-foreground/70" />}
    </>
  )
  const style = cn(
    'relative flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left',
    // Dividers start under the text, not under the icon.
    'not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border',
    media ? 'not-last:after:left-[72px]' : 'not-last:after:left-4',
    to &&
      'outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted',
    to && action && 'has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 has-[a:focus-visible]:ring-inset',
    className
  )
  if (to && action)
    return (
      // The link covers the whole row, and the button sits on top of it.
      <div className={style}>
        <Link to={to} className="flex min-w-0 flex-1 items-center gap-3 outline-none after:absolute after:inset-0">
          {content}
        </Link>
        <div className="relative z-10 flex-none">{action}</div>
      </div>
    )
  if (to)
    return (
      <Link to={to} className={style}>
        {content}
      </Link>
    )
  if (htmlFor)
    return (
      <label htmlFor={htmlFor} className={style}>
        {content}
      </label>
    )
  return <div className={style}>{content}</div>
}
