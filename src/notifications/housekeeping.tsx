import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, CircleArrowUp, History, Puzzle, RotateCw, X, type LucideIcon } from 'lucide-react'
import { RestartNeeded, useCanRestart, useNeedsRestart } from '@/app/Restart'
import { useFailingAddons } from '@/addons/FailingAddons'
import { SERVER_PACKAGE, type Addon, type Problem } from '@/addons/model'
import { addressOf, listNames } from '@/addons/AddonList'
import { useAddons } from '@/addons/useAddons'
import { useHistoryProviders } from '@/addons/useHistoryProviders'
import { useUpdates } from '@/addons/useUpdates'
import { Row } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { queries } from '@/server/queries'
import { VERSION_ADDRESS } from '@/settings/pages'

/** What a toast says about one thing, and where touching it leads. */
export interface Announcement {
  key: string
  icon: LucideIcon
  title: string
  line?: string
  to: string
  /** Other pages that say the same. */
  alsoOn?: string[]
  /** It isn't news here, such as something that was there before this page opened. */
  isQuiet?: boolean
  /** Happening again is news, however soon. */
  isNewsAgain?: boolean
}

type Kind = 'installs' | 'failing' | 'restart' | 'updates' | 'history'

interface Housekeeping {
  id: string
  kind: Kind
  content: ReactNode
  /** What a toast says when it arrives. A row can stand for several things that arrive one by one. */
  announcements: Announcement[]
}

const UPDATES = '/addons/updates'
const pageOf = (e: Addon) => (e.id === SERVER_PACKAGE ? VERSION_ADDRESS : addressOf(e))
/** Updates lists what is installed, with how far its update got. */
const isInUpdates = ({ installed, change }: Addon) => !!installed && change?.kind === 'update'

function wordsFor({ id, name, change, installed }: Addon, problem: Problem) {
  if (id === SERVER_PACKAGE) return { title: 'Couldn’t update Signal K', line: 'The server log says why' }
  if (problem === 'change') return { title: `Couldn’t ${change!.kind} ${name}`, line: 'Its page says what went wrong' }
  if (problem === 'cantRun') return { title: `${name} can’t run`, line: 'WebAssembly is turned off' }
  const status = installed?.status
  // Between two tries it says something else.
  return { title: `${name} has a problem`, line: status?.type === 'error' ? status.message : status?.lastError }
}

/**
 * What an admin has to deal with in Signal K itself, each leading to the page where it is dealt with. Add new kinds
 * here, and the bell, the page and the toasts pick them up. Only an admin can ask the server for these.
 */
export function useHousekeeping(): Housekeeping[] {
  const needsRestart = useNeedsRestart()
  const canRestart = useCanRestart()
  const { changed } = useAddons()
  const { available } = useUpdates()
  const history = useHistoryProviders()
  const failing = useFailingAddons()
  const items: Housekeeping[] = []
  for (const failure of failing.addons ?? []) {
    const { addon, problem, isOld } = failure
    const key = `${problem} ${addon.id}`
    const { title, line } = wordsFor(addon, problem)
    const to = pageOf(addon)
    const alsoOn = problem === 'change' && isInUpdates(addon) ? [UPDATES] : []
    items.push({
      id: key,
      kind: problem === 'change' ? 'installs' : 'failing',
      content: (
        <Row
          to={to}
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
      announcements: [{ key, icon: Puzzle, title, line, to, alsoOn, isQuiet: isOld, isNewsAgain: true }]
    })
  }
  if (needsRestart) {
    const done = changed.filter(({ change }) => change?.step === 'done')
    // With nothing left to update, Updates offers the restart whatever it is for.
    const isOfferedInUpdates = done.some(isInUpdates) || (canRestart && !available.length)
    items.push({
      id: 'restart',
      kind: 'restart',
      content: (
        <div className="flex min-h-14 items-center gap-4 px-4 py-2.5 not-last:border-b">
          <RestartNeeded />
        </div>
      ),
      // Settings saved in this browser wait for one too, and saving them already said so.
      announcements: done.length
        ? [
            {
              key: 'restart',
              icon: RotateCw,
              title: 'Restart Signal K to finish',
              to: '/notifications',
              alsoOn: [...done.map(pageOf), ...(isOfferedInUpdates ? [UPDATES] : [])]
            }
          ]
        : []
    })
  }
  const serverUpdate = useQuery(queries.store).data?.serverUpdate
  if (serverUpdate) {
    const said = { title: 'Signal K has an update', line: `Version ${serverUpdate}`, to: VERSION_ADDRESS }
    items.push({
      id: 'server',
      kind: 'updates',
      content: <Row {...said} />,
      announcements: [{ key: `server ${serverUpdate}`, icon: CircleArrowUp, ...said }]
    })
  }
  if (available.length)
    items.push({
      id: 'updates',
      kind: 'updates',
      content: <UpdatesAvailable addons={available} />,
      announcements: available.map((e) => ({
        key: `update ${e.id} ${e.installed!.update}`,
        icon: CircleArrowUp,
        title: `${e.name} has an update`,
        line: `Version ${e.installed!.update}`,
        to: UPDATES
      }))
    })
  // One that was uninstalled isn't coming back, so there is nothing to wait for.
  if (history.missing?.isInstalled) {
    const said = {
      title: `${history.missing.name} isn’t keeping history`,
      line: history.inUse ? `${history.inUse.name} is answering for now` : 'Nothing else can answer',
      to: '/settings/history'
    }
    items.push({
      id: 'history',
      kind: 'history',
      content: <Row {...said} />,
      announcements: [{ key: 'history', icon: History, ...said }]
    })
  }
  return items
}

/** What toasts say about all of it, by kind. A kind is undefined until Signal K has said what there is of it. */
export function useAnnouncements(): Record<Kind, Announcement[] | undefined> {
  const items = useHousekeeping()
  const { catalog, isPending, error } = useAddons()
  const store = useQuery(queries.store).data
  const history = useQuery(queries.history).data
  // What is installed comes from other places than the store does, in any order.
  const isLoaded = !isPending && !error
  const hasFailing = !!useFailingAddons().addons && isLoaded
  const isKnown: Record<Kind, boolean> = {
    installs: hasFailing && !!store,
    failing: hasFailing,
    restart: !!store,
    // Without the internet the catalog is empty, which doesn't mean that the updates in it have gone.
    updates: isLoaded && !!store && !catalog.isOffline,
    history: !!history
  }
  const of = (kind: Kind) =>
    isKnown[kind] ? items.filter((item) => item.kind === kind).flatMap((item) => item.announcements) : undefined
  return {
    installs: of('installs'),
    failing: of('failing'),
    restart: of('restart'),
    updates: of('updates'),
    history: of('history')
  }
}

function UpdatesAvailable({ addons }: { addons: Addon[] }) {
  const count = addons.length
  return (
    <Row
      to="/addons/updates"
      title={count === 1 ? '1 add-on has an update' : `${count} add-ons have updates`}
      line={listNames(addons)}
    />
  )
}
