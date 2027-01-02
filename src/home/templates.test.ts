import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import type { LayoutPage, WidgetItem } from './model'
import { TYPES, typeOf } from '@/widgets/catalog'
import {
  asOrdinary,
  changesOf,
  dashboardsFor,
  type Part,
  pagesToSave,
  rulesOf,
  templateOf,
  TEMPLATES,
  startPages,
  widgetsFor,
  withNewIds
} from './templates'
import { arrangementOf } from './arrange'
import { removePage } from './layout'
import { placeIn } from './grids'
import { readingOrder, WIDE } from './places'
import { PAGE_ICONS } from './PageIcon'

const item = (path: string, value: unknown = 1): Item => ({ path, value, values: {} })
const BOAT = [
  item('electrical.batteries.house.voltage'),
  item('electrical.batteries.house.capacity.stateOfCharge'),
  item('electrical.batteries.starter.voltage'),
  // Nothing a battery widget shows, so not a battery to show.
  item('electrical.batteries.spare.chemistry', 'LiFePO4'),
  item('electrical.solar.1.panelPower'),
  item('electrical.alternators.main.voltage'),
  item('tanks.fuel.0.currentLevel'),
  item('tanks.freshWater.0.currentLevel'),
  item('tanks.freshWater.1.currentLevel'),
  item('navigation.speedOverGround'),
  item('environment.wind.speedApparent'),
  item('environment.wind.angleApparent')
]
const electrical = templateOf('electrical')!
const tanks = templateOf('tanks')!
const underway = templateOf('underway')!
const founds = (widgets: WidgetItem[]) => widgets.map((each) => each.root ?? each.paths!.value!.path)
const CHART = { id: 'chart', name: 'Chart', open: '/chart/' }

describe('templates', () => {
  it('each name a widget and an icon there is, and sizes the widget comes in', () => {
    expect(new Set(TEMPLATES.map((template) => template.id)).size).toBe(TEMPLATES.length)
    for (const template of TEMPLATES) {
      expect(PAGE_ICONS).toHaveProperty(template.icon)
      for (const rule of rulesOf(template)) {
        const type = typeOf(rule.widget)!
        expect(TYPES).toContain(type)
        if (rule.size) expect(type.sizes).toContain(rule.size)
        if (rule.slot) expect(type.slots).toHaveProperty(rule.slot)
        else expect(type.device).toBeDefined()
      }
    }
  })

  it('have one size for all that shares a part', () => {
    const parts = (part: Part): Part[] => (part.is === 'stack' ? part.children.flatMap(parts) : [part])
    for (const part of TEMPLATES.flatMap(({ body }) => parts(body)))
      if (part.is === 'widgets') expect(new Set(part.rules.map(({ size }) => size)).size).toBe(1)
  })

  it('finds every device that reports something its widget shows', () => {
    const found = widgetsFor(electrical, BOAT)
    expect(founds(found)).toEqual([
      'electrical.batteries.house',
      'electrical.batteries.starter',
      'electrical.solar.1',
      'electrical.alternators.main'
    ])
    expect(found[0]).toMatchObject({ widget: 'battery', size: '2x1', root: 'electrical.batteries.house' })
    // Each kind is drawn by a widget of its own kind, which is what names it.
    expect(found[3]!.widget).toBe('alternator')
    expect(widgetsFor(templateOf('engines')!, BOAT)).toEqual([])
  })

  it('finds values in the order the template names them', () => {
    expect(founds(widgetsFor(templateOf('sailing')!, BOAT))).toEqual([
      'environment.wind.angleApparent',
      'environment.wind.speedApparent',
      'navigation.speedOverGround'
    ])
  })

  it('shows a value once, from the first of its paths the boat reports', () => {
    const both = [item('environment.depth.belowKeel'), item('environment.depth.belowTransducer'), ...BOAT]
    expect(founds(widgetsFor(underway, both))).toEqual([
      'navigation.speedOverGround',
      'environment.depth.belowTransducer',
      'environment.wind.speedApparent'
    ])
    const quiet = [item('environment.depth.belowTransducer', null), item('environment.depth.belowSurface', null)]
    expect(founds(widgetsFor(underway, [...quiet, item('environment.depth.belowKeel')]))).toEqual([
      'environment.depth.belowKeel'
    ])
    expect(founds(widgetsFor(underway, quiet))).toEqual(['environment.depth.belowTransducer'])
  })

  it('put each thing in its place, in the order a phone shows them', () => {
    const [made, ...more] = dashboardsFor(underway, BOAT, CHART)
    expect(more).toEqual([])
    expect(made![0]).toEqual({ type: 'frame', id: 'underway:chart', app: 'chart', places: { '8x6': [0, 0, 6, 6] } })
    expect(made![1]).toMatchObject({ type: 'widget', widget: 'number', size: '2x1', places: { '8x6': [6, 0, 2, 3] } })
    for (const template of TEMPLATES)
      for (const items of dashboardsFor(template, [...BOAT, item('propulsion.port.revolutions')], CHART)) {
        // Every place is one a dashboard takes as it is.
        const { places } = arrangementOf({ items }, [], WIDE)
        expect(items.map((item) => placeIn(item, WIDE))).toEqual(items.map(({ id }) => places.get(id)))
        expect(readingOrder(places)).toEqual(items.map(({ id }) => id))
      }
  })

  it('give the room of what the boat doesn’t report to the others', () => {
    const placesOf = (items: Item[], chart?: typeof CHART) =>
      dashboardsFor(underway, items, chart).map((made) => made.map((item) => placeIn(item, WIDE)))
    const all = [...BOAT, item('navigation.courseOverGroundTrue'), item('environment.depth.belowKeel')]
    const heights = (items: Item[]) =>
      placesOf(items, CHART)[0]!
        .slice(1)
        .map((place) => place![3])
    expect(heights(all)).toEqual([2, 2, 1, 1])
    expect(heights(BOAT)).toEqual([3, 3])
    // Without a chart app the values have the whole dashboard, and a boat that reports nothing has a chart alone.
    expect(placesOf(all)[0]).toEqual([
      [0, 0, 4, 3],
      [4, 0, 4, 3],
      [0, 3, 4, 3],
      [4, 3, 4, 3]
    ])
    expect(placesOf([], CHART)).toEqual([[[0, 0, 8, 6]]])
    expect(dashboardsFor(electrical, [], CHART)).toEqual([])
  })

  it('puts a boat’s devices in the same order on a dashboard saved by its name as on a new one', () => {
    const heard = ['tanks.freshWater.10', 'tanks.wasteWater.0', 'tanks.freshWater.2', 'tanks.fuel.1', 'tanks.fuel.0']
    const items = heard.map((root) => item(`${root}.currentLevel`))
    const made = founds(dashboardsFor(tanks, items).flat() as WidgetItem[])
    const saved = { items: [], preset: 'tanks' }
    expect(made.toSorted()).toEqual(heard.toSorted())
    expect(founds(widgetsFor(tanks, items, saved))).toEqual(made)
    // The same ones, whichever was heard first.
    expect(founds(widgetsFor(tanks, items.toReversed(), saved))).toEqual(made)
    // By the number in a name, and not letter by letter.
    expect(made.indexOf('tanks.freshWater.2')).toBeLessThan(made.indexOf('tanks.freshWater.10'))
    // Names that differ only in how a number is written have one order too.
    const alike = ['electrical.batteries.bank1', 'electrical.batteries.bank01'].map((root) => item(`${root}.voltage`))
    const batteries = founds(widgetsFor(electrical, alike, { items: [], preset: 'electrical' }))
    expect(batteries).toEqual(['electrical.batteries.bank01', 'electrical.batteries.bank1'])
    expect(founds(widgetsFor(electrical, alike.toReversed(), { items: [], preset: 'electrical' }))).toEqual(batteries)
    expect(founds(dashboardsFor(electrical, alike.toReversed()).flat() as WidgetItem[])).toEqual(batteries)
    // An order someone gave still leads among its kind, and the rest follow by name.
    const order = ['tanks.fuel.1', 'tanks.freshWater.10']
    const ordered = founds(widgetsFor(tanks, items, { ...saved, order }))
    expect(ordered.filter((found) => found.startsWith('tanks.fuel'))).toEqual(['tanks.fuel.1', 'tanks.fuel.0'])
    expect(ordered.filter((found) => found.startsWith('tanks.freshWater'))).toEqual([
      'tanks.freshWater.10',
      'tanks.freshWater.2'
    ])
    expect(founds(widgetsFor(tanks, items.toReversed(), { ...saved, order }))).toEqual(ordered)
  })

  it('go on to another dashboard with what one doesn’t hold', () => {
    const many = Array.from({ length: 53 }, (_, index) => item(`electrical.batteries.${index + 1}.voltage`))
    const made = dashboardsFor(electrical, many, CHART)
    expect(made.map(({ length }) => length)).toEqual([48, 5])
    expect(new Set(made.flat().map(({ id }) => id)).size).toBe(53)
    // The same ones, whichever was heard first.
    expect(founds(made[1] as WidgetItem[])[0]).toBe('electrical.batteries.49')
    expect(dashboardsFor(electrical, many.toReversed(), CHART)).toEqual(made)
    // What a template names first comes first.
    const waste = ['tanks.blackWater.0', 'tanks.wasteWater.10', 'tanks.wasteWater.2'].map((root) =>
      item(`${root}.currentLevel`)
    )
    expect(founds(dashboardsFor(tanks, waste)[0] as WidgetItem[])).toEqual([
      'tanks.wasteWater.2',
      'tanks.wasteWater.10',
      'tanks.blackWater.0'
    ])
    const pages = startPages(many)
    expect(pages.map(({ id, name }) => [id, name])).toEqual([
      ['electrical', 'Electrical'],
      ['electrical-2', undefined]
    ])
  })

  it('can be added twice, since what is added has ids of its own', () => {
    const [made] = dashboardsFor(tanks, BOAT)
    const all = [...withNewIds(made!), ...withNewIds(made!)]
    expect(new Set(all.map(({ id }) => id)).size).toBe(6)
    expect(all[0]).toEqual({ ...made![0], id: expect.stringMatching(/^[0-9a-f]{12}$/) })
  })
})

describe('a Home nobody has arranged', () => {
  it('has a page for each kind of equipment there is, the same ones each time', () => {
    const pages = startPages(BOAT, CHART)
    expect(pages.map(({ name }) => name)).toEqual(['Underway', 'Electrical', 'Tanks'])
    expect(pages[0]!.items[0]).toMatchObject({ type: 'frame', id: 'underway:chart', app: 'chart' })
    expect(startPages(BOAT, CHART)).toEqual(pages)
    const ids = pages.flatMap(({ items }) => items.map(({ id }) => id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has none when there is nothing for them', () => {
    expect(startPages([])).toEqual([])
  })
})

describe('a page saved by the name of its template', () => {
  const kip = { type: 'app' as const, id: '@mxtommy/kip' }
  const widgets = (page: LayoutPage) => asOrdinary(page, BOAT).items as WidgetItem[]

  it('is the ordinary page it stands for, with what was added to it last', () => {
    const page = { id: 'x1', name: 'My tanks', items: [kip], preset: 'tanks', hidden: ['tanks.fuel.0'] }
    const own = asOrdinary(page, BOAT)
    expect(Object.keys(own).sort()).toEqual(['id', 'items', 'name'])
    expect(own).toMatchObject({ id: 'x1', name: 'My tanks' })
    expect(own.items.map((each) => (each as WidgetItem).root ?? each.id)).toEqual([
      'tanks.freshWater.0',
      'tanks.freshWater.1',
      kip.id
    ])
    // Worked out again as values change, it holds the same widgets.
    expect(asOrdinary(page, BOAT)).toEqual(own)
  })

  it('shares no widget with an ordinary page made from the same template', () => {
    const ordinary = startPages(BOAT).find(({ name }) => name === 'Tanks')!
    const old = asOrdinary({ id: 'x1', items: [], preset: 'tanks' }, BOAT)
    expect(new Set([...ordinary.items, ...old.items].map(({ id }) => id)).size).toBe(6)
  })

  it('keeps the sizes and the order someone chose', () => {
    const order = ['tanks.freshWater.1', 'tanks.freshWater.0']
    const page = { items: [], preset: 'tanks', order, sizes: { 'tanks.fuel.0': '2x1', 'tanks.freshWater.0': '9x9' } }
    // It is packed, as it was, since its order is someone's own.
    expect(widgets(page).every(({ places }) => !places)).toBe(true)
    expect(widgets(page).map(({ root, size }) => [root, size])).toEqual([
      ['tanks.fuel.0', '2x1'],
      ['tanks.freshWater.1', '1x2'],
      ['tanks.freshWater.0', '1x2']
    ])
  })

  it('stays as it was saved until it is changed itself', () => {
    const saved: LayoutPage[] = [
      { items: [kip] },
      { id: 'x1', items: [], preset: 'tanks' },
      { items: [], preset: 'engines' }
    ]
    const from = saved.map((page) => asOrdinary(page, BOAT))
    // Another page changed, and the pages carried around.
    const other = [from[1]!, { ...from[0]!, items: [] }]
    expect(pagesToSave(other, from, saved)).toEqual([saved[1], { items: [] }])
    const own = { ...from[1]!, items: from[1]!.items.slice(1) }
    expect(pagesToSave([from[0]!, own, from[2]!], from, saved)).toEqual([saved[0], own, saved[2]])
    // Its spacing is its own, as its name is.
    const close = { ...from[1]!, spacing: 'none' }
    expect(pagesToSave([from[0]!, close, from[2]!], from, saved)[1]).toEqual({ ...saved[1], spacing: 'none' })
    // Removing one before it writes down what it was called, which says nothing about what is on it.
    const identified = from.map((page, index) => ({ ...page, id: ['home', 'x1', 'x2'][index]! }))
    expect(pagesToSave(removePage(identified, 1), identified, saved)[1]).toEqual({
      id: 'x2',
      name: 'Dashboard 3',
      items: [],
      preset: 'engines'
    })
  })

  it('is read without trusting its shape', () => {
    const page = { items: [], hidden: 'all', order: [3, 'tanks.fuel.0'], sizes: [] }
    expect(changesOf(page)).toEqual({ hidden: new Set(), order: ['tanks.fuel.0'], sizes: {} })
    expect(templateOf(3)).toBeUndefined()
    const later = { items: [kip], preset: 'later-version' }
    expect(asOrdinary(later, BOAT)).toBe(later)
  })
})
