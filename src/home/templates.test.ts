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
import { readingOrder } from './places'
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
const APPS = [CHART, { id: 'kip', name: 'KIP', open: '/kip/' }]
const home = templateOf('home')!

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
      'environment.wind.angleApparent',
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
    expect(made![0]).toEqual({ type: 'frame', id: 'underway:chart', app: 'chart', place: [0, 0, 16, 16] })
    expect(made![1]).toMatchObject({ type: 'widget', widget: 'number', size: '2x1', place: [16, 0, 8, 4] })
    for (const template of TEMPLATES)
      for (const items of dashboardsFor(template, [...BOAT, item('propulsion.port.revolutions')], CHART, APPS)) {
        // Every place is one a dashboard takes as it is.
        const { places } = arrangementOf({ items }, APPS)
        expect(items.map(({ place }) => place)).toEqual(items.map(({ id }) => places.get(id)))
        expect(readingOrder(places)).toEqual(items.map(({ id }) => id))
      }
  })

  it('give the room of what the boat doesn’t report to the others', () => {
    const placesOf = (items: Item[], chart?: typeof CHART) =>
      dashboardsFor(underway, items, chart).map((made) => made.map(({ place }) => place))
    const all = [...BOAT, item('navigation.courseOverGroundTrue'), item('environment.depth.belowKeel')]
    // Speed and depth, the wind's dial, then its speed and the course.
    expect(placesOf(all, CHART)[0]!.slice(1)).toEqual([
      [16, 0, 4, 4],
      [20, 0, 4, 4],
      [16, 4, 8, 8],
      [16, 12, 4, 4],
      [20, 12, 4, 4]
    ])
    expect(placesOf(BOAT, CHART)[0]!.slice(1)).toEqual([
      [16, 0, 8, 4],
      [16, 4, 8, 8],
      [16, 12, 8, 4]
    ])
    // Without a chart app the values have the whole dashboard, and a boat that reports nothing has a chart alone.
    expect(placesOf(all)[0]).toEqual([
      [0, 0, 12, 4],
      [12, 0, 12, 4],
      [0, 4, 16, 8],
      [0, 12, 12, 4],
      [12, 12, 12, 4]
    ])
    expect(placesOf([], CHART)).toEqual([[[0, 0, 24, 16]]])
    expect(dashboardsFor(electrical, [], CHART)).toEqual([])
  })

  it('go on to another dashboard with what one doesn’t hold', () => {
    const many = Array.from({ length: 45 }, (_, index) => item(`electrical.batteries.${index + 1}.voltage`))
    const made = dashboardsFor(electrical, many, CHART)
    expect(made.map(({ length }) => length)).toEqual([40, 5])
    expect(new Set(made.flat().map(({ id }) => id)).size).toBe(45)
    // The same ones, whichever was heard first.
    expect(founds(made[1] as WidgetItem[])[0]).toBe('electrical.batteries.41')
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
      [undefined, undefined],
      ['electrical', 'Electrical'],
      ['electrical-2', undefined]
    ])
  })

  it('can be added twice, since what is added has ids of its own', () => {
    const [made] = dashboardsFor(tanks, BOAT)
    const all = [...withNewIds(made!), ...withNewIds(made!)]
    expect(new Set(all.map(({ id }) => id)).size).toBe(6)
    expect(all[0]).toEqual({ ...made![0], id: expect.stringMatching(/^[0-9a-f]{12}$/) })
    // An icon is known by its app.
    const icons = dashboardsFor(home, [], undefined, APPS)[0]!
    expect(withNewIds(icons)).toEqual(icons)
  })
})

describe('a Home nobody has arranged', () => {
  it('has a page for each kind of equipment there is, the same ones each time', () => {
    const pages = startPages(BOAT, APPS, CHART)
    // The first is headed by the boat's name.
    expect(pages.map(({ id, name }) => name ?? id)).toEqual([undefined, 'Underway', 'Electrical', 'Tanks'])
    expect(pages[1]!.items[0]).toMatchObject({ type: 'frame', id: 'underway:chart', app: 'chart' })
    expect(startPages(BOAT, APPS, CHART)).toEqual(pages)
    const ids = pages.flatMap(({ items }) => items.map(({ id }) => id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has only its first when there is nothing for the others', () => {
    expect(startPages([])).toEqual([{ spacing: 'tight', items: [] }])
    expect(startPages([], APPS)[0]!.items.map(({ id }) => id)).toEqual(['chart', 'kip'])
  })

  it('opens on what matters most on the boat, over its apps', () => {
    const [made, ...more] = dashboardsFor(home, [...BOAT, item('environment.depth.belowKeel')], CHART, APPS)
    expect(more).toEqual([])
    const seen = made!.map((each) => [each.type === 'widget' ? founds([each])[0] : each.id, each.place])
    expect(seen).toEqual([
      ['electrical.batteries.house', [0, 0, 8, 3]],
      ['environment.wind.angleApparent', [8, 0, 8, 6]],
      ['environment.depth.belowKeel', [16, 0, 8, 3]],
      ['electrical.batteries.starter', [0, 3, 8, 3]],
      ['environment.wind.speedApparent', [16, 3, 8, 3]],
      ['navigation.speedOverGround', [0, 6, 8, 6]],
      ['tanks.fuel.0', [8, 6, 5, 6]],
      ['tanks.freshWater.0', [13, 6, 6, 6]],
      ['tanks.freshWater.1', [19, 6, 5, 6]],
      ['chart', [0, 12, 4, 4]],
      ['kip', [4, 12, 4, 4]]
    ])
  })

  it('shows the first few devices on Home, and the rest on their own dashboards', () => {
    const many = [1, 2, 3, 10].flatMap((at) => [
      item(`electrical.batteries.${at}.voltage`),
      item(`tanks.fuel.${at}.currentLevel`),
      item(`tanks.freshWater.${at}.currentLevel`)
    ])
    const made = dashboardsFor(home, many.toReversed())
    expect(made).toHaveLength(1)
    expect(founds(made[0] as WidgetItem[]).toSorted()).toEqual(
      [
        ...['electrical.batteries.1', 'electrical.batteries.2'],
        ...['tanks.fuel.1', 'tanks.fuel.2', 'tanks.freshWater.1', 'tanks.freshWater.2']
      ].toSorted()
    )
    // A kind takes the room another leaves.
    const oneOfWater = many.filter(({ path }) => !/freshWater\.(2|3|10)/.test(path))
    expect(founds(dashboardsFor(home, oneOfWater)[0] as WidgetItem[]).filter((root) => /tanks/.test(root))).toEqual([
      ...[1, 2, 3].map((at) => `tanks.fuel.${at}`),
      'tanks.freshWater.1'
    ])
    // The same ones whichever was heard first, when only a zero tells them apart.
    const alike = ['house0', 'house01', 'house1'].map((id) => item(`electrical.batteries.${id}.voltage`))
    expect(dashboardsFor(home, alike.toReversed())).toEqual(dashboardsFor(home, alike))
  })

  it('has every app however many there are, under what else is on it', () => {
    const apps = Array.from({ length: 20 }, (_, at) => ({ id: `app-${at}`, name: `App ${at}`, open: '/' }))
    const [made] = dashboardsFor(home, BOAT, undefined, apps)
    const icons = made!.filter(({ type }) => type === 'app')
    expect(icons).toHaveLength(20)
    expect(icons.at(-1)!.place).toEqual([9, 20, 3, 4])
    const { places } = arrangementOf({ items: made! }, apps)
    expect(made!.map(({ place }) => place)).toEqual(made!.map(({ id }) => places.get(id)))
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
    expect(widgets(page).every(({ place }) => !place)).toBe(true)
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
