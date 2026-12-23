import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Card, Row } from '@/components/Card'
import { Spinner } from '@/components/Message'
import type { Change, Addon } from './model'
import { AddonIcon } from './AddonIcon'

// One card of rows on a phone, then as many columns of cards as fit.
const LAYOUT = cn(
  '@2xl:grid @2xl:grid-cols-2 @2xl:gap-3 @2xl:overflow-visible @2xl:rounded-none @2xl:bg-transparent @2xl:shadow-none',
  '@[70rem]:grid-cols-3 @[96rem]:grid-cols-4 @[124rem]:grid-cols-5 @[152rem]:grid-cols-6'
)
// Short lists always end on a full row: two rows at four or more columns, six entries below that.
const SHORT = cn(
  '@max-[152rem]:[&>:nth-child(n+11)]:hidden @max-[96rem]:[&>:nth-child(n+7)]:hidden @max-[124rem]:[&>:nth-child(n+9)]:hidden',
  '@max-[96rem]:[&>:nth-child(6)]:not-last:after:hidden'
)
const CELL = '@2xl:rounded-card @2xl:bg-card @2xl:shadow-card @2xl:not-last:after:hidden'

interface AddonListProps {
  addons: Addon[]
  short?: boolean
  /** The line under each name. Defaults to what the add-on does, or that nobody looks after it. */
  line?: (addon: Addon) => ReactNode
  /** Marks at the end of each row. Defaults to "Installed" and anything in progress. */
  end?: (addon: Addon) => ReactNode
  /** A button beside each row. */
  action?: (addon: Addon) => ReactNode
}

export function AddonList({ addons, short, line = lineOf, end = installState, action }: AddonListProps) {
  return (
    <Card className={cn(LAYOUT, short && SHORT)}>
      {addons.map((e) => (
        <Row
          key={e.id}
          to={addressOf(e)}
          media={<AddonIcon addon={e} />}
          title={e.name}
          line={line(e)}
          end={end(e)}
          action={action?.(e)}
          className={CELL}
        />
      ))}
    </Card>
  )
}

export const addressOf = (e: Pick<Addon, 'id'>, page?: 'about' | 'log' | 'versions' | 'changes' | 'checks') =>
  `/addons/${encodeURIComponent(e.id)}${page ? `/${page}` : ''}`

/** Where an update goes from and to. */
export const versionsOf = ({ installed }: Addon) =>
  installed && (installed.update ? `${installed.version} to ${installed.update}` : installed.version)

export const UNMAINTAINED = 'No longer maintained'

/** Being given up on matters more than what an add-on does, to anyone about to install or keep it. */
export const lineOf = (e: Addon) => (e.deprecated ? UNMAINTAINED : e.line)

function installState(e: Addon) {
  if (e.change) return <ChangeMark change={e.change} />
  return e.installed && 'Installed'
}

const WORDS: Record<Change['kind'], { working: string; failed: string }> = {
  install: { working: 'Installing', failed: 'Not installed' },
  update: { working: 'Updating', failed: 'Not updated' },
  uninstall: { working: 'Removing', failed: 'Not removed' }
}

export function ChangeMark({ change }: { change: Change }) {
  if (change.step === 'failed') return <span className="text-destructive">{WORDS[change.kind].failed}</span>
  if (change.step === 'done') return 'Needs restart'
  return (
    <>
      <Spinner className="size-4" /> {change.step === 'waiting' ? 'Waiting' : WORDS[change.kind].working}
    </>
  )
}

export const listNames = (addons: { name: string }[]) => new Intl.ListFormat('en').format(addons.map((e) => e.name))
