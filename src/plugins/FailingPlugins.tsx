import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { connection, useConnectionOpens } from '@/server/connection'
import { queries, useIsAdmin } from '@/server/queries'
import { nameOf, useDismissals } from './dismissals'
import { failing, isOver, notYetFailing, recovered, resume, watch, type Watch } from './failing'
import { problemsOf, type Plugin, type Problem } from './model'
import { usePlugins } from './usePlugins'

export interface FailingPlugin {
  plugin: Plugin
  problem: Problem
  /** It was already failing at the first look, so it isn't news. */
  isOld?: boolean
}
interface Failing {
  /** One for each problem, so nothing is dismissed that wasn't listed. Undefined until it is known what was dismissed. */
  plugins?: FailingPlugin[]
  /** Those that report an error, which hasn't lasted long enough to be one of `plugins`. Undefined before the first look. */
  waiting?: Plugin[]
  dismiss: (failing: FailingPlugin) => void
}

const NOBODY: Failing = { plugins: [], waiting: [], dismiss: () => {} }
const FailingContext = createContext<Failing>(NOBODY)

/** Plugins with a problem that nobody has dismissed. An error it reports has to last a while first. Only admins get any. */
export const useFailingPlugins = () => use(FailingContext)

/** How often to look at the clock while the server says the same thing. */
const LOOK_MS = 5000

/** Watches the plugins from one place, so moving between pages doesn't start the clock again. */
export function FailingPlugins({ children }: { children: ReactNode }) {
  const isAdmin = useIsAdmin()
  return isAdmin ? <Watching>{children}</Watching> : children
}

function Watching({ children }: { children: ReactNode }) {
  const { all, installed, isPending, error, catalog } = usePlugins()
  const hasStore = !catalog.isPending && !catalog.isOffline
  const [watched, setWatched] = useState<Watch>()
  const statuses = useQuery(queries.statuses).data
  const opens = useConnectionOpens()
  const opensBefore = useRef(opens)
  const on = useMemo(
    () => new Set(installed.filter((e) => e.installed?.state === 'on').map((e) => e.installed!.plugin!.id)),
    [installed]
  )

  const reported = failing(watched ?? new Map())
  const found = all.flatMap((plugin): FailingPlugin[] => {
    const problems: FailingPlugin[] = problemsOf(plugin)
      .filter((problem) => problem !== 'error')
      .map((problem) => ({ plugin, problem }))
    const id = plugin.installed?.plugin?.id
    const error = id !== undefined && on.has(id) && reported.find((r) => r.id === id)
    if (error) problems.push({ plugin, problem: 'error', isOld: error.isOld })
    return problems
  })
  const dismissals = useDismissals(found.length > 0)

  // The latest of each, so the clock below keeps its beat however often this draws.
  const latest = useRef({ on, watched, dismissals })
  useEffect(() => void (latest.current = { on, watched, dismissals }))

  useEffect(() => {
    if (opens === opensBefore.current) return
    opensBefore.current = opens
    setWatched((before) => before && resume(before, Date.now()))
  }, [opens])

  useEffect(() => {
    if (isPending || !statuses) return
    const look = () => {
      // What was last heard says nothing about now.
      if (connection.state !== 'open') return
      const { on } = latest.current
      setWatched((before) => watch(before, statuses, (id) => on.has(id), Date.now()))
    }
    look()
    const timer = setInterval(look, LOOK_MS)
    return () => clearInterval(timer)
  }, [statuses, isPending])

  useEffect(() => {
    // A plugin missing from a list that couldn't be read hasn't been uninstalled.
    if (isPending || error) return
    const forget = () => {
      if (connection.state !== 'open') return
      const { watched, dismissals } = latest.current
      const working = watched ? recovered(watched, Date.now()) : []
      const over = dismissals.names.filter((name) => isOver(name, all, working, hasStore))
      // Nobody asked for this, and it is tried again next time, so a failure says nothing.
      if (over.length) dismissals.remove(over).catch(() => {})
    }
    forget()
    const timer = setInterval(forget, LOOK_MS)
    return () => clearInterval(timer)
  }, [all, isPending, error, hasStore])

  const isDismissed = ({ plugin, problem }: FailingPlugin) => dismissals.names.includes(nameOf(problem, plugin.id))
  const early = new Set(watched && notYetFailing(watched))
  const value: Failing = {
    plugins: dismissals.isKnown ? found.filter((failure) => !isDismissed(failure)) : undefined,
    waiting:
      watched && dismissals.isKnown
        ? installed.filter((plugin) => {
            const id = plugin.installed?.plugin?.id
            return id !== undefined && on.has(id) && early.has(id) && !isDismissed({ plugin, problem: 'error' })
          })
        : undefined,
    dismiss: ({ plugin, problem }) =>
      void dismissals
        .add([nameOf(problem, plugin.id)])
        .catch((error: Error) => toast.error('Couldn’t dismiss it', { description: error.message }))
  }
  return <FailingContext value={value}>{children}</FailingContext>
}
