import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Card, Row } from '@/components/Card'
import { Spinner } from '@/components/Message'
import type { Change, Extension } from './model'
import { ExtensionIcon } from './ExtensionIcon'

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

interface ExtensionListProps {
  extensions: Extension[]
  short?: boolean
  /** The line under each name. Defaults to what the extension does. */
  line?: (extension: Extension) => ReactNode
  /** Marks at the end of each row. Defaults to "Installed" and anything in progress. */
  end?: (extension: Extension) => ReactNode
  /** A button beside each row. */
  action?: (extension: Extension) => ReactNode
}

export function ExtensionList({
  extensions,
  short,
  line = (e) => e.line,
  end = installState,
  action
}: ExtensionListProps) {
  return (
    <Card className={cn(LAYOUT, short && SHORT)}>
      {extensions.map((e) => (
        <Row
          key={e.id}
          to={addressOf(e)}
          media={<ExtensionIcon extension={e} />}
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

export const addressOf = (e: Pick<Extension, 'id'>, page?: 'about' | 'log' | 'versions') =>
  `/extensions/${encodeURIComponent(e.id)}${page ? `/${page}` : ''}`

/** Where an update goes from and to. */
export const versionsOf = ({ installed }: Extension) =>
  installed && (installed.update ? `${installed.version} to ${installed.update}` : installed.version)

const installState = (e: Extension) => (e.change ? <ChangeMark change={e.change} /> : e.installed && 'Installed')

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

export const listNames = (extensions: { name: string }[]) =>
  new Intl.ListFormat('en').format(extensions.map((e) => e.name))
