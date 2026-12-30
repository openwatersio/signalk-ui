import type { ReactNode } from 'react'
import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import { Card, Row } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { addressOf, hasProblem, needsAttention, type Change, type Plugin } from './model'
import { PluginIcon } from './PluginIcon'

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

interface PluginListProps {
  plugins: Plugin[]
  short?: boolean
  /** The line under each name. Defaults to what the plugin does. */
  line?: (plugin: Plugin) => ReactNode
  /** Marks at the end of each row. Defaults to "Installed" and anything in progress. */
  end?: (plugin: Plugin) => ReactNode
  /** A button beside each row. */
  action?: (plugin: Plugin) => ReactNode
  /** Shows each name and line whole on a narrow screen, where a button and the chevron leave too little room for one line. */
  whole?: boolean
}

export function PluginList({
  plugins,
  short,
  line = (e) => e.line,
  end = installState,
  action,
  whole
}: PluginListProps) {
  const shown = (text: ReactNode) =>
    whole && text ? <span className="wrap-anywhere whitespace-normal">{text}</span> : text
  return (
    <Card className={cn(LAYOUT, short && SHORT)}>
      {plugins.map((e) => {
        const mark = end(e)
        return (
          <Row
            key={e.id}
            to={addressOf(e)}
            media={<PluginIcon plugin={e} />}
            title={shown(e.name)}
            line={shown(line(e))}
            end={withProblem(e, mark)}
            action={action?.(e)}
            className={CELL}
          />
        )
      })}
    </Card>
  )
}

export { addressOf }

/** Where an update goes from and to. Until a restart, what is installed says the version it had before. */
export function versionsOf({ installed, change }: Plugin) {
  if (!installed) return undefined
  // Trying again after a failure goes to the newest.
  const to = change?.step === 'failed' ? (installed.update ?? change.version) : (change?.version ?? installed.update)
  if (to) return `${installed.version} to ${to}`
  // Only the server knows what it installed, and an old one doesn't say.
  return change?.step === 'done' ? undefined : installed.version
}

/** One mark for anything wrong with a plugin. Its page says what. Color is kept for what someone can act on. */
const Problem = ({ plugin }: { plugin: Plugin }) => (
  <TriangleAlert
    role="img"
    aria-label="Has a problem"
    className={cn('size-4', needsAttention(plugin) && 'text-destructive')}
  />
)

/** The end of a row, led by the mark when something is wrong with the plugin. */
export const withProblem = (e: Plugin, mark: ReactNode) =>
  hasProblem(e) ? (
    <>
      <Problem plugin={e} />
      {mark}
    </>
  ) : (
    mark
  )

/** What a plugin says about itself matters most when it's a problem. */
export function statusLine(e: Plugin) {
  const status = e.installed?.status
  if (e.installed?.cantRun) return <span className="text-destructive">WebAssembly is disabled</span>
  if (status?.type === 'error') return <span className="text-destructive">{status.message}</span>
  return e.line
}

export function onOff(e: Plugin) {
  if (e.change) return <ChangeMark change={e.change} />
  return e.installed?.state === 'off' && 'Disabled'
}

function installState(e: Plugin) {
  if (e.change) return <ChangeMark change={e.change} />
  return e.installed && 'Installed'
}

const WORDS: Record<Change['kind'], { working: string; failed: string }> = {
  install: { working: 'Installing', failed: 'Install failed' },
  update: { working: 'Updating', failed: 'Update failed' },
  uninstall: { working: 'Uninstalling', failed: 'Uninstall failed' }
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

export const listNames = (plugins: { name: string }[]) => new Intl.ListFormat('en').format(plugins.map((e) => e.name))
