import { readdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/saved/dashboards.json'
import { typeOf } from '@/widgets/catalog'
import { sizeOf } from '@/widgets/slots'
import { arrangementOf, setPlaces } from './arrange'
import { countInBar } from '@/app/navigation'
import {
  changePage,
  framesOn,
  movePage,
  newPage,
  pageIds,
  withIds,
  pageName,
  pagesFor,
  putApp,
  readSaved,
  removePage,
  shownOn
} from './layout'
import { pagesToSave } from './templates'
import { iconOf } from './PageIcon'
import { buildApps, type App, type LayoutPage } from './model'
import { UPRIGHT, WIDE, type Place } from './places'

type Thing = { app: string } | { widget: string; size: string }

const FOLDER = new URL('../../test/contract/saved/', import.meta.url)
const appsOf = (installed: string[]) => buildApps(installed.map((name) => ({ name })))

/** Each dashboard as the phone apps show it: its things in the order of its list, an app frame as its app, each app once. */
const dashboardsOf = (pages: LayoutPage[], found: App[]) => {
  const ids = pageIds(pages)
  return pages.map((page, on) => {
    const seen = new Set<string>()
    const app = (id: string): Thing[] => {
      if (seen.has(id) || !found.some((each) => each.id === id)) return []
      seen.add(id)
      return [{ app: id }]
    }
    const beside = shownOn(pages, found, on)
    const frames = framesOn(pages, on)
    const things = page.items.flatMap((item): Thing[] => {
      const frame = frames.find((each) => each === item)
      if (frame) return app(frame.app)
      return beside
        .filter((each) => each.item === item)
        .flatMap((each): Thing[] =>
          each.app ? app(each.app.id) : [{ widget: each.item.id, size: sizeOf(each.item, typeOf(each.item.widget)) }]
        )
    })
    // The menu draws the icon from the id it calls the dashboard by.
    const id = ids[on]!
    return { id, name: pageName(page, on), icon: iconOf({ id, icon: page.icon }, on) ?? null, things }
  })
}

const LISTS = ['dashboards', 'saves', 'edits', 'places', 'bar'] as const

it('runs every file and list about what the web saves', () => {
  expect(readdirSync(FOLDER).filter((name) => !name.startsWith('.'))).toEqual(['dashboards.json', 'unit-presets.json'])
  expect(Object.keys(contract)).toEqual(['about', ...LISTS])
  for (const list of LISTS) expect(contract[list].length, list).toBeGreaterThan(0)
})

describe('the dashboards the phone apps show', () => {
  it.each(contract.dashboards)('$name', (each) => {
    const found = appsOf(each.installed)
    const { own, boat } = each as { own?: unknown; boat?: unknown }
    const shown = dashboardsOf(pagesFor(found, readSaved(own), readSaved(boat)), found)
    if (process.env.WRITE_SAVED) Object.assign(each, { expected: shown })
    expect(shown).toEqual((each as { expected?: unknown }).expected)
  })
})

describe('what a phone has in its bar', () => {
  it.each(contract.bar)('$name', (each) => {
    const before = [...each.dashboards, ...each.after]
    const shown = countInBar(before.length)
    const isFull = shown < before.length
    const expected = {
      bar: [...before.slice(0, shown), 'Notifications', isFull ? 'More' : 'Settings'],
      more: isFull ? [...before.slice(shown), 'Settings'] : []
    }
    if (process.env.WRITE_SAVED) Object.assign(each, { expected })
    expect(expected).toEqual((each as { expected?: unknown }).expected)
  })
})

describe('where everything on a dashboard is', () => {
  it.each(contract.places)('$name', (each) => {
    const found = appsOf(each.installed)
    const page = readSaved({ pages: each.pages }).pages![each.on]
    const on = Object.fromEntries(
      [WIDE, UPRIGHT].map((grid) => [grid.id, Object.fromEntries(arrangementOf(page, found, grid).places)])
    )
    if (process.env.WRITE_SAVED) Object.assign(each, { expected: on })
    expect(on).toEqual((each as { expected?: unknown }).expected)
  })
})

describe('what the web saves', () => {
  it.each(contract.saves)('$name', (each) => {
    const found = appsOf(each.installed)
    const pages = readSaved({ pages: each.pages }).pages!
    const ids = new Set(pages.flatMap(({ items }) => items.map(({ id }) => id)))
    const places = new Map(Object.entries(each.places ?? {}) as unknown as [string, Place][])
    const next = each.app
      ? putApp(pages, each.on, each.app)
      : setPlaces(pages, each.on, places, found, each.grid === UPRIGHT.id ? UPRIGHT : WIDE)
    // An id made up for something new is a different one each time.
    const saved = next.map((page) => ({
      ...page,
      items: page.items.map((item) => (item.type !== 'frame' || ids.has(item.id) ? item : { ...item, id: 'new' }))
    }))
    const dashboards = dashboardsOf(readSaved({ pages: saved }).pages!, found)
    if (process.env.WRITE_SAVED) Object.assign(each, { saved, dashboards })
    expect(saved).toEqual((each as { saved?: unknown }).saved)
    expect(dashboards).toEqual((each as { dashboards?: unknown }).dashboards)
  })
  it.each(contract.edits)('$name', (each) => {
    type Step = { add?: true; move?: number[]; remove?: number; change?: number; name?: string; icon?: string }
    const before = pagesFor([], readSaved({ pages: each.pages }))
    const pages = withIds(before)
    const next = (each.do as Step[]).reduce((all, { add, move, remove, change, ...how }) => {
      if (add) return [...all, { ...newPage(all), id: 'new' }]
      if (move) return movePage(all, move[0]!, move[1]!)
      return remove === undefined ? changePage(all, change!, how) : removePage(all, remove)
    }, pages)
    const saved = JSON.parse(JSON.stringify(pagesToSave(next, pages, before)))
    if (process.env.WRITE_SAVED) Object.assign(each, { saved })
    expect(saved).toEqual((each as { saved?: unknown }).saved)
  })
  if (process.env.WRITE_SAVED)
    it('writes them', () => writeFileSync(new URL('dashboards.json', FOLDER), JSON.stringify(contract, null, 2) + '\n'))
})
