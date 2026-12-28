import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import type { LayoutPage, WidgetItem } from './model'
import { TYPES, typeOf } from '@/widgets/catalog'
import {
  asOrdinary,
  changesOf,
  itemsFor,
  pagesToSave,
  templateOf,
  TEMPLATES,
  startPages,
  widgetsFor
} from './templates'
import { removePage } from './layout'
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
      for (const rule of template.rules) {
        const type = typeOf(rule.widget)!
        expect(TYPES).toContain(type)
        if (rule.size) expect(type.sizes).toContain(rule.size)
        if (rule.slot) expect(type.slots).toHaveProperty(rule.slot)
        else expect(type.device).toBeDefined()
      }
    }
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

  it('make items like any others, each with an id of its own', () => {
    const [frame, speed, ...rest] = itemsFor(underway, BOAT, CHART)
    expect(frame).toEqual({ type: 'frame', id: expect.stringMatching(/^[0-9a-f]{12}$/), app: 'chart' })
    expect(speed).toMatchObject({ type: 'widget', widget: 'number', size: '2x1' })
    expect(rest).toHaveLength(1)
    // The same template can be added twice.
    const all = [...itemsFor(tanks, BOAT), ...itemsFor(tanks, BOAT)]
    expect(new Set(all.map(({ id }) => id)).size).toBe(6)
    // Without a chart app there are only the widgets, and a chart is something to show on a boat that reports nothing.
    expect(itemsFor(underway, BOAT).map(({ type }) => type)).toEqual(['widget', 'widget'])
    expect(itemsFor(underway, [], CHART)).toHaveLength(1)
    expect(itemsFor(electrical, [], CHART)).toEqual([])
  })
})

describe('a Home nobody has arranged', () => {
  it('has a page for each kind of equipment there is, the same ones each time', () => {
    const pages = startPages(BOAT, CHART)
    expect(pages.map(({ name }) => name)).toEqual(['Underway', 'Electrical', 'Tanks'])
    expect(pages[0]!.items[0]).toEqual({ type: 'frame', id: 'underway:chart', app: 'chart' })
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
