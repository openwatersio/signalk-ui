// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/housekeeping.json'
import { nameOf } from '@/plugins/dismissals'
import { failing, failuresOf, isOver, notYetFailing, recovered, resume, watch } from '@/plugins/failing'
import { historyOf } from '@/plugins/history'
import { buildPlugins } from '@/plugins/model'
import { listNames } from '@/plugins/PluginList'
import { shortList, waitingForRestart } from '@/plugins/restart'
import type { HistoryProviders, ServerPlugin, Status, Store } from '@/server/types'
import { failureNotice, historyNotice, serverUpdateNotice, updatesNotice } from './notices'

interface Answers {
  plugins: unknown
  webapps?: unknown
  store: unknown
  statuses?: unknown
}
const read = ({ plugins, webapps = [], store, statuses = [] }: Answers) =>
  buildPlugins({
    plugins: plugins as ServerPlugin[],
    webapps: webapps as never,
    store: store as Store,
    statuses: statuses as Status[]
  })

describe('failing', () => {
  it.each(contract.failing)('$name', ({ start, spans, ...expected }) => {
    let now = 0
    let watched = watch(undefined, start, () => true, now)
    for (const span of spans) {
      const end = now + span.seconds * 1000
      if ('isLost' in span) watched = resume(watched, (now = end))
      else
        while (now < end)
          watched = watch(watched, span.says, (id) => !('off' in span && span.off?.includes(id)), (now += 5000))
    }
    expect(failing(watched).map(({ id }) => id)).toEqual(expected.failing)
    expect(notYetFailing(watched)).toEqual(expected.undecided)
    expect(recovered(watched, now)).toEqual(expected.recovered)
  })
})

describe('over', () => {
  it.each(contract.over)('$name', ({ dismissed, recovered, hasStore, expected, ...answers }) => {
    expect(isOver(dismissed, read(answers), recovered, hasStore)).toBe(expected)
  })
})

describe('notices', () => {
  it.each(contract.notices)('$name', ({ failing, dismissed, expected, ...answers }) => {
    const all = read(answers)
    const installed = all.filter((e) => e.installed)
    const reported = failing.map((id) => ({ id, isOld: false }))
    const serverUpdate = (answers.store as Store).serverUpdate
    const history = 'history' in answers ? (answers.history as HistoryProviders) : undefined
    const notices = [
      ...failuresOf(all, reported)
        .filter(({ plugin, problem }) => !(dismissed as string[]).includes(nameOf(problem, plugin.id)))
        .map(({ plugin, problem }) => failureNotice(plugin, problem)),
      serverUpdate ? serverUpdateNotice(serverUpdate) : undefined,
      updatesNotice(all),
      historyNotice(historyOf(history, installed, true))
    ]
    expect(notices.filter((notice) => notice)).toEqual(expected)
  })
})

describe('restart', () => {
  it.each(contract.restart)('$name', ({ expected, ...answers }) => {
    const { shown, more } = shortList(waitingForRestart(read(answers)) ?? [])
    const said = more ? [...shown, { name: `${more} more` }] : shown
    expect(said.length ? listNames([...said]) : null).toBe(expected)
  })
})
