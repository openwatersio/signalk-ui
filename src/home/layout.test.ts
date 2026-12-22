import { describe, expect, it } from 'vitest'
import { add, byLastUsed, isOn, move, pagesFor, readSaved, remove } from './layout'
import { buildApps, type LayoutPage } from './model'

const page = (...ids: string[]): LayoutPage => ({ items: ids.map((id) => ({ type: 'app', id })) })
const ids = (pages: LayoutPage[]) => pages.map((each) => each.items.map((item) => item.id))
const apps = buildApps([{ name: 'a' }, { name: 'b' }, { name: 'c' }])

describe('pagesFor', () => {
  it('shows every app until someone arranges them', () => {
    expect(ids(pagesFor(apps))).toEqual([['a', 'b', 'c']])
  })

  it('prefers this person’s pages, then the boat’s', () => {
    expect(ids(pagesFor(apps, {}, { pages: [page('c')] }))).toEqual([['c']])
    expect(ids(pagesFor(apps, { pages: [page('b', 'a')] }, { pages: [page('c')] }))).toEqual([['b', 'a']])
  })

  it('keeps an emptied Home empty', () => {
    expect(ids(pagesFor(apps, { pages: [page()] }))).toEqual([[]])
  })
})

describe('arranging', () => {
  const pages = [page('a', 'b', 'c')]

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
    expect(ids(remove(pages, 'b'))).toEqual([['a', 'c']])
    expect(ids(add(pages, 'd'))).toEqual([['a', 'b', 'c', 'd']])
    expect(add(pages, 'a')).toBe(pages)
    expect(ids(add([], 'a'))).toEqual([['a']])
    expect(isOn(pages, 'a')).toBe(true)
    expect(isOn(pages, 'd')).toBe(false)
  })

  it('leaves what it was given as it was', () => {
    move(pages, 0, 2)
    remove(pages, 'a')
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

  it('keeps the first of anything that is there twice', () => {
    const app = { type: 'app', id: 'a' }
    expect(readSaved({ pages: [{ items: [app, { type: 'app', id: 'b' }, app] }, { items: [app] }] }).pages).toEqual([
      { items: [app, { type: 'app', id: 'b' }] },
      { items: [] }
    ])
  })

  it('keeps a kind of item it doesn’t know yet', () => {
    const widget = { type: 'widget', id: 'depth', size: '2x1' }
    expect(readSaved({ pages: [{ items: [widget] }] }).pages![0]!.items).toEqual([widget])
  })
})

it('lists the most recently used first, then the rest by name', () => {
  expect(byLastUsed(apps, { c: 20, b: 10 }).map((app) => app.id)).toEqual(['c', 'b', 'a'])
  expect(byLastUsed(apps).map((app) => app.id)).toEqual(['a', 'b', 'c'])
})
