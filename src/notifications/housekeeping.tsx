import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, CircleArrowUp, History, Puzzle, X, type LucideIcon } from 'lucide-react'
import { useFailingPlugins } from '@/plugins/FailingPlugins'
import type { Plugin } from '@/plugins/model'
import { usePlugins } from '@/plugins/usePlugins'
import { useCanChooseHistory, useHistoryProviders } from '@/plugins/useHistoryProviders'
import { useUpdates } from '@/plugins/useUpdates'
import { Row } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { queries } from '@/server/queries'
import { UPDATES, failureNotice, historyNotice, serverUpdateNotice, updatesNotice, type Kind } from './notices'

/** Tells each kind apart, in the list and on a toast. */
const ICONS: Record<Kind, LucideIcon> = {
  installs: Puzzle,
  failing: Puzzle,
  updates: CircleArrowUp,
  history: History
}

function KindIcon({ kind }: { kind: Kind }) {
  const Icon = ICONS[kind]
  return <Icon aria-hidden className="size-6 flex-none text-primary" />
}

/** What a toast says about one thing, and where touching it leads. */
export interface Announcement {
  key: string
  icon: LucideIcon
  title: string
  line?: string
  to: string
  /** Goes along to that page, out of its address. */
  state?: object
  /** Other pages that say the same. */
  alsoOn?: string[]
  /** It isn't news here, such as something that was there before this page opened. */
  isQuiet?: boolean
  /** Someone is waiting on an answer, so it doesn't leave by itself. */
  stays?: boolean
  /** Happening again is news, however soon. */
  isNewsAgain?: boolean
}

interface Housekeeping {
  id: string
  kind: Kind
  content: ReactNode
  /** What a toast says when it arrives. A row can stand for several things that arrive one by one. */
  announcements: Announcement[]
}

/** Updates lists what is installed, with how far its update got. */
const isInUpdates = ({ installed, change }: Plugin) => !!installed && change?.kind === 'update'

/**
 * What an admin has to deal with in Signal K itself, each leading to the page where it is dealt with. Add new kinds
 * here, and the menu, the page and the toasts pick them up. Only an admin can ask the server for these.
 */
export function useHousekeeping(): Housekeeping[] {
  const { available } = useUpdates()
  const history = useHistoryProviders()
  const failing = useFailingPlugins()
  const items: Housekeeping[] = []
  for (const failure of failing.plugins ?? []) {
    const { plugin, problem, isOld } = failure
    const { id, kind, title, line, to } = failureNotice(plugin, problem)
    const alsoOn = problem === 'change' && isInUpdates(plugin) ? [UPDATES] : []
    items.push({
      id,
      kind,
      content: (
        <Row
          to={to}
          media={<KindIcon kind={kind} />}
          // Whole, since a long name would leave out what is wrong with it.
          title={<span className="whitespace-normal">{title}</span>}
          line={line}
          action={
            <span className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                aria-label="Dismiss"
                title="Dismiss"
                onClick={() => failing.dismiss(failure)}
              >
                <X className="size-5" />
              </Button>
              <ChevronRight className="pointer-events-none size-5 flex-none text-muted-foreground/70" />
            </span>
          }
        />
      ),
      announcements: [{ key: id, icon: ICONS[kind], title, line, to, alsoOn, isQuiet: isOld, isNewsAgain: true }]
    })
  }
  const serverUpdate = useQuery(queries.store).data?.serverUpdate
  if (serverUpdate) {
    const { id, kind, ...said } = serverUpdateNotice(serverUpdate)
    items.push({
      id,
      kind,
      content: <Row media={<KindIcon kind={kind} />} {...said} />,
      announcements: [{ key: `server ${serverUpdate}`, icon: ICONS[kind], ...said }]
    })
  }
  const updates = updatesNotice(available)
  if (updates) {
    const { id, kind, ...said } = updates
    items.push({
      id,
      kind,
      content: <Row media={<KindIcon kind={kind} />} {...said} />,
      announcements: available.map((e) => ({
        key: `update ${e.id} ${e.installed!.update}`,
        icon: ICONS[kind],
        title: `${e.name} has an update`,
        line: `Version ${e.installed!.update}`,
        to: UPDATES
      }))
    })
  }
  const lost = historyNotice(history)
  if (lost) {
    const { id, kind, ...said } = lost
    // Whole, as a failing plugin's is.
    const title = <span className="whitespace-normal">{said.title}</span>
    items.push({
      id,
      kind,
      content: <Row media={<KindIcon kind={kind} />} {...said} title={title} />,
      announcements: [{ key: id, icon: ICONS[kind], ...said }]
    })
  }
  return items
}

interface Checks {
  /** Signal K hasn't said yet what there is. */
  isPending: boolean
  failed?: { why: string; retry: () => void }
  /** Plugins that report an error, which is listed once it has lasted. */
  waiting: Plugin[]
}

/** What is still in the way of saying that `useHousekeeping` has everything. Being without the internet isn't. */
export function useHousekeepingChecks(): Checks {
  const client = useQueryClient()
  const { catalog, isPending, error } = usePlugins()
  const { plugins, waiting } = useFailingPlugins()
  const version = useQuery(queries.version)
  const saysHistory = useCanChooseHistory() && !!version.data
  const history = useHistoryProviders()
  const retry = () =>
    [queries.plugins, queries.webapps, queries.store].forEach(
      ({ queryKey }) => void client.refetchQueries({ queryKey, exact: true })
    )
  const problem = error ?? catalog.error
  return {
    isPending:
      isPending ||
      catalog.isPending ||
      !plugins ||
      !waiting ||
      version.isPending ||
      // Servers that don't say which plugins keep history are never heard from.
      (saysHistory && !history.isKnown),
    failed: problem ? { why: problem.message, retry } : undefined,
    waiting: waiting ?? []
  }
}

/** What toasts say about all of it, by kind. A kind is undefined until Signal K has said what there is of it. */
export function useAnnouncements(): Record<Kind, Announcement[] | undefined> {
  const items = useHousekeeping()
  const { catalog, isPending, error } = usePlugins()
  const store = useQuery(queries.store).data
  const history = useQuery(queries.history).data
  // What is installed comes from other places than the store does, in any order.
  const isLoaded = !isPending && !error
  const hasFailing = !!useFailingPlugins().plugins && isLoaded
  const isKnown: Record<Kind, boolean> = {
    installs: hasFailing && !!store,
    failing: hasFailing,
    // Without the internet the catalog is empty, which doesn't mean that the updates in it have gone.
    updates: isLoaded && !!store && !catalog.isOffline,
    history: !!history
  }
  const of = (kind: Kind) =>
    isKnown[kind] ? items.filter((item) => item.kind === kind).flatMap((item) => item.announcements) : undefined
  return {
    installs: of('installs'),
    failing: of('failing'),
    updates: of('updates'),
    history: of('history')
  }
}
