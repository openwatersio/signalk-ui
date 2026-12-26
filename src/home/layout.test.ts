import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/home.json'
import {
  addItem,
  byLastUsed,
  canShow,
  changePage,
  frameOn,
  isOn,
  move,
  movePage,
  moveTo,
  newPage,
  pageIds,
  pageName,
  pagesFor,
  putApp,
  readSaved,
  remove,
  removePage,
  replace,
  shownOn
} from './layout'
import { buildApps, type AppItem, type LayoutPage } from './model'

const page = (...ids: string[]): LayoutPage => ({ items: ids.map((id) => ({ type: 'app', id })) })
const icon = (app: string) => ({ app, isLarge: false })
const large = (app: string) => ({ app, isLarge: true })
const ids = (pages: LayoutPage[]) => pages.map((each) => each.items.map((item) => item.id))
const apps = buildApps([{ name: 'a' }, { name: 'b' }, { name: 'c' }])

describe('what Home shows', () => {
  it.each(contract.shown)('$name', ({ installed, own, boat, expected }) => {
    const found = buildApps(installed.map((name) => ({ name })))
    const pages = pagesFor(found, readSaved(own), readSaved(boat))
    const shown = pages.flatMap((_, on) => shownOn(pages, found, on))
    // As one list, the way the phone apps show it, which has each app once.
    expect([...new Set(shown.flatMap(({ app }) => app?.id ?? []))]).toEqual(expected)
  })
})

describe('arranging', () => {
  const pages = [page('a', 'b', 'c')]

  it('adds a widget at the end, and puts a changed one where it was', () => {
    const widget = { type: 'widget', id: 'w1', widget: 'number' } as const
    const added = addItem(pages, widget)
    expect(ids(added)).toEqual([['a', 'b', 'c', 'w1']])
    const changed = replace(move(added, 3, 0), { ...widget, size: '2x1' })
    expect(changed[0]!.items[0]).toEqual({ ...widget, size: '2x1' })
    expect(ids(changed)).toEqual([['w1', 'a', 'b', 'c']])
  })

  it('moves an app to where another is', () => {
    expect(ids(move(pages, 0, 2))).toEqual([['b', 'c', 'a']])
    expect(ids(move(pages, 2, 0))).toEqual([['c', 'a', 'b']])
  })

  it('stops at either end', () => {
    expect(ids(move(pages, 0, -1))).toEqual([['a', 'b', 'c']])
    expect(ids(move(pages, 2, 9))).toEqual([['a', 'b', 'c']])
    expect(move(pages, 7, 0)).toBe(pages)
  })

  it('removes and adds without touching the rest', () => {
    expect(ids(remove(pages, 'b', 0))).toEqual([['a', 'c']])
    expect(ids(putApp(pages, 0, icon('d')))).toEqual([['a', 'b', 'c', 'd']])
    expect(putApp(pages, 0, icon('a'))).toBe(pages)
    expect(ids(putApp([], 0, icon('a')))).toEqual([['a']])
    expect(isOn(pages, 'a')).toBe(true)
    expect(isOn(pages, 'd')).toBe(false)
  })

  it('leaves what it was given as it was', () => {
    move(pages, 0, 2)
    remove(pages, 'a', 0)
    expect(ids(pages)).toEqual([['a', 'b', 'c']])
  })
})

describe('readSaved', () => {
  it('takes nothing from something that isn’t a layout', () => {
    for (const junk of [null, 'x', 3, [], undefined]) expect(readSaved(junk)).toEqual({})
  })

  it('drops what has the wrong shape and keeps what it doesn’t know', () => {
    expect(
      readSaved({
        pages: [{ items: [{ type: 'app', id: 'a' }, { id: 4 }, null, 'b'], name: 'Helm' }, { nothing: true }],
        lastUsed: { a: 5, b: 'yesterday' },
        theme: 'night'
      })
    ).toEqual({
      pages: [{ items: [{ type: 'app', id: 'a' }], name: 'Helm' }],
      lastUsed: { a: 5 },
      theme: 'night'
    })
  })

  it('keeps a background that is one of the choices', () => {
    for (const background of [{ kind: 'auto' }, { kind: 'none' }, { kind: 'photo', id: 1234 }])
      expect(readSaved({ background })).toEqual({ background })
    // An empty object is what a choice that was taken back is saved as.
    for (const background of [{}, 'auto', { kind: 'photo' }, { kind: 'photo', id: 1.5 }, null])
      expect(readSaved({ background })).toEqual({})
  })

  it('keeps the first of anything that is on a page twice, and of a widget that is on two', () => {
    const app = { type: 'app', id: 'a' }
    const widget = { type: 'widget', id: 'w1', widget: 'number' }
    const saved = { pages: [{ items: [app, widget, app] }, { items: [widget, app] }] }
    expect(readSaved(saved).pages).toEqual([{ items: [app, widget] }, { items: [app] }])
  })

  it('keeps a widget whole, with what this version doesn’t understand', () => {
    const widget = {
      type: 'widget',
      id: 'w1',
      widget: 'ext:somewhere/tanks',
      size: '4x2',
      later: 'kept',
      paths: { tanks: { paths: ['tanks.fuel.0.currentLevel'] }, value: { path: 'a.b', scale: { lower: 5, upper: 1 } } },
      options: { label: 'Tanks', decimals: 99 }
    }
    expect(readSaved({ pages: [{ items: [widget] }] }).pages![0]!.items).toEqual([widget])
  })

  it('keeps a kind of item it doesn’t know yet', () => {
    const folder = { type: 'folder', id: 'tools', items: ['a'] }
    expect(readSaved({ pages: [{ items: [folder] }] }).pages![0]!.items).toEqual([folder])
  })
})

it('lists the most recently used first, then the rest by name', () => {
  expect(byLastUsed(apps, { c: 20, b: 10 }).map((app) => app.id)).toEqual(['c', 'b', 'a'])
  expect(byLastUsed(apps).map((app) => app.id)).toEqual(['a', 'b', 'c'])
})

describe('pages', () => {
  it('adds to and carries to a page saved by its preset as to any other', () => {
    const ready = { items: [], preset: 'electrical' }
    expect(putApp([page('a'), ready], 1, icon('b'))[1]!.items).toEqual([{ type: 'app', id: 'b' }])
    expect(moveTo([page('a'), ready], 'a', 1, 0)[1]!.items.map((each) => each.id)).toEqual(['a'])
  })

  const pages: LayoutPage[] = [page('a', 'b'), { ...page('c'), id: 'x1', name: 'Sailing' }, page()]

  it('calls a page by its id, and by its place when it has none', () => {
    expect(pageIds(pages)).toEqual(['home', 'x1', 'page-3'])
    expect(
      pageIds([
        { ...page(), id: 'x1' },
        { ...page(), id: 'x1' }
      ])
    ).toEqual(['x1', 'page-2'])
    // A page called by its place never takes an id another page was saved with.
    expect(pageIds([{ ...page(), id: 'page-2' }, page()])).toEqual(['page-2', 'page-2-2'])
    expect(pageIds([{ ...page(), id: 'page-3' }, page(), page()])).toEqual(['page-3', 'page-2', 'page-3-2'])
    expect(pageIds([page(), { ...page(), id: 'home' }])).toEqual(['page-1', 'home'])
  })

  it('names a page that has no name by its place', () => {
    expect(pages.map(pageName)).toEqual(['Home', 'Sailing', 'Page 3'])
    expect(pageName({ ...page(), name: '  ' }, 1)).toBe('Page 2')
  })

  it('arranges one page without touching the others', () => {
    expect(ids(move(pages, 0, 1))).toEqual([['b', 'a'], ['c'], []])
    expect(ids(putApp(pages, 2, icon('d')))).toEqual([['a', 'b'], ['c'], ['d']])
    expect(ids(move(pages, 0, 1, 5))).toEqual(ids(pages))
  })

  it('gives a layout with no pages its first when something is added', () => {
    expect(ids(putApp([], 0, icon('a')))).toEqual([['a']])
  })

  it('carries something to another page', () => {
    expect(ids(moveTo(pages, 'a', 1, 0))).toEqual([['b'], ['c', 'a'], []])
    expect(moveTo(pages, 'a', 9, 0)).toBe(pages)
    expect(moveTo(pages, 'nope', 1, 0)).toBe(pages)
  })

  it('adds, moves, renames and removes pages', () => {
    const added = [...pages, newPage(pages)]
    expect(added[3]).toMatchObject({ name: 'Page 4', items: [] })
    expect(added[3]!.id).toMatch(/^[0-9a-f]{8}$/)
    expect(ids(movePage(pages, 1, 0))).toEqual([['c'], ['a', 'b'], []])
    expect(movePage(pages, 0, 9)).toBe(pages)
    expect(changePage(pages, 1, { name: 'Under sail', icon: 'wind' })[1]).toMatchObject({
      id: 'x1',
      name: 'Under sail',
      icon: 'wind'
    })
    expect(changePage(pages, 1, { name: ' ' })[1]).not.toHaveProperty('name')
    expect(changePage(pages, 1, { name: ' Under sail ' })[1]!.name).toBe('Under sail')
    // What isn't being changed stays, even an icon this version has no picture for.
    const newer = [{ ...page(), name: 'Deck', icon: 'kayak' }]
    expect(changePage(newer, 0, { name: 'Foredeck' })[0]).toEqual({ items: [], name: 'Foredeck', icon: 'kayak' })
    // A new page takes the next number no page is called by.
    expect(newPage([page(), { ...page(), name: 'Page 3' }]).name).toBe('Page 4')
    expect(ids(removePage(pages, 0))).toEqual([['c'], []])
    expect(removePage([page('a')], 0)).toHaveLength(1)
  })

  it('keeps a page’s own fields, and ones it doesn’t know, when read from storage', () => {
    const saved = readSaved({ pages: [{ id: 'x1', name: 'Sailing', icon: 'wind', preset: 'sailing', items: [] }] })
    expect(saved.pages).toEqual([{ id: 'x1', name: 'Sailing', icon: 'wind', preset: 'sailing', items: [] }])
  })
})

describe('an app on Home', () => {
  const pages: LayoutPage[] = [page('a', 'b'), page('c')]
  const iconOf = (id: string): AppItem => ({ type: 'app', id })

  it('has its icon on each page once', () => {
    const both = putApp(pages, 1, icon('a'))
    expect(ids(both)).toEqual([
      ['a', 'b'],
      ['c', 'a']
    ])
    expect(putApp(both, 1, icon('a'))).toBe(both)
    expect(readSaved({ pages: both }).pages).toEqual(both)
    // Taking one off its page leaves the other, and no page gets a second.
    expect(ids(remove(both, 'a', 0))).toEqual([['b'], ['c', 'a']])
    expect(ids(moveTo(both, 'a', 1, 0))).toEqual([['b'], ['c', 'a']])
  })

  it('runs at the front of a page that has none running, beside its icon', () => {
    const shown = putApp(pages, 0, large('a'))
    expect(frameOn(shown)).toEqual({ type: 'frame', id: expect.any(String), app: 'a' })
    expect(ids(shown)).toEqual([[frameOn(shown)!.id, 'a', 'b'], ['c']])
    expect(canShow(shown, 0, large('c'))).toBe(false)
    expect(putApp(shown, 0, large('c'))).toBe(shown)
    expect(canShow(shown, 1, large('a'))).toBe(true)
  })

  it('goes from its icon to running and back', () => {
    const shown = putApp(pages, 0, large('a'), iconOf('a'))
    const frame = frameOn(shown)!
    expect(ids(shown)).toEqual([[frame.id, 'b'], ['c']])
    expect(putApp(shown, 0, icon('a'), frame)).toEqual(pages)
  })

  it('gives its place to another app, at the same size', () => {
    expect(ids(putApp(pages, 0, icon('c'), iconOf('a')))).toEqual([['c', 'b'], ['c']])
    // One that is on the page already has no place for a second icon.
    expect(putApp(pages, 0, icon('b'), iconOf('a'))).toBe(pages)
    const shown = putApp(pages, 0, large('a'))
    const later = { ...frameOn(shown)!, size: '6x4' }
    const changed = putApp([{ items: [later] }], 0, large('c'), later)
    expect(changed).toEqual([{ items: [{ ...later, app: 'c' }] }])
  })
})
