import { readdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/saved/dashboards.json'
import { typeOf } from '@/widgets/catalog'
import { sizeOf } from '@/widgets/slots'
import { arrangementOf, setPlaces } from './arrange'
import { framesOn, pagesFor, putApp, readSaved, shownOn } from './layout'
import { buildApps, type App, type LayoutPage } from './model'
import { UPRIGHT, WIDE, type Place } from './places'

type Thing = { app: string } | { widget: string; size: string }

const FOLDER = new URL('../../test/contract/saved/', import.meta.url)
const appsOf = (installed: string[]) => buildApps(installed.map((name) => ({ name })))

/** The same for two values that differ only in the order of their fields. */
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, each]) => [key, sorted(each)])
        )
      : value

/** As one list, the way the phone apps show it: an app frame as its app, each app once, and the same widget once. */
function phoneList(pages: LayoutPage[], found: App[]): Thing[] {
  const seen = new Set<string>()
  const once = (key: string, thing: Thing): Thing[] => {
    if (seen.has(key)) return []
    seen.add(key)
    return [thing]
  }
  const app = (id: string) => (found.some((each) => each.id === id) ? once(`app ${id}`, { app: id }) : [])
  return pages.flatMap((page, on) => {
    const beside = shownOn(pages, found, on)
    const frames = framesOn(pages, on)
    return page.items.flatMap((item): Thing[] => {
      const frame = frames.find((each) => each === item)
      if (frame) return app(frame.app)
      return beside
        .filter((each) => each.item === item)
        .flatMap((each): Thing[] => {
          if (each.app) return app(each.app.id)
          const { id, widget, paths, root, options } = each.item
          const same = JSON.stringify(sorted([widget, paths ?? null, root ?? null, options ?? null]))
          return once(same, { widget: id, size: sizeOf(each.item, typeOf(widget)) })
        })
    })
  })
}

it('runs every file and list about what the web saves', () => {
  expect(readdirSync(FOLDER).filter((name) => !name.startsWith('.'))).toEqual(['dashboards.json'])
  expect(Object.keys(contract)).toEqual(['about', 'phone', 'saves', 'places'])
  expect(contract.phone.length && contract.saves.length && contract.places.length).toBeTruthy()
})

describe('what a phone shows of saved dashboards', () => {
  it.each(contract.phone)('$name', ({ installed, own, boat, expected }) => {
    const found = appsOf(installed)
    expect(phoneList(pagesFor(found, readSaved(own), readSaved(boat)), found)).toEqual(expected)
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
    const phone = phoneList(readSaved({ pages: saved }).pages!, found)
    if (process.env.WRITE_SAVED) Object.assign(each, { saved, phone })
    expect(saved).toEqual(each.saved)
    expect(phone).toEqual(each.phone)
  })
  if (process.env.WRITE_SAVED)
    it('writes them', () => writeFileSync(new URL('dashboards.json', FOLDER), JSON.stringify(contract, null, 2) + '\n'))
})
