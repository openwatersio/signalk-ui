import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import type { WidgetItem } from './model'
import { TYPES, typeOf } from '@/widgets/catalog'
import {
  changesOf,
  countFor,
  foundAt,
  hideFound,
  ownPage,
  presetOf,
  PRESETS,
  resizeFound,
  sectionsOf,
  shiftFound
} from './presets'
import { PAGE_ICONS } from './Pages'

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
const electrical = presetOf('electrical')!
const tanks = presetOf('tanks')!
const founds = (sections: ReturnType<typeof sectionsOf>) =>
  sections.map((section) => [section.title, ...section.widgets.map(foundAt)])

describe('ready-made pages', () => {
  it('each name a widget and an icon there is, and sizes the widget comes in', () => {
    expect(new Set(PRESETS.map((preset) => preset.preset)).size).toBe(PRESETS.length)
    for (const preset of PRESETS) {
      expect(PAGE_ICONS).toHaveProperty(preset.icon)
      for (const rule of preset.sections) {
        const type = typeOf(rule.widget)!
        expect(TYPES).toContain(type)
        if (rule.size) expect(type.sizes).toContain(rule.size)
        if (rule.slot) expect(type.slots).toHaveProperty(rule.slot)
        else expect(type.device).toBeDefined()
      }
    }
  })

  it('finds every device that reports something its widget shows, under a heading for its kind', () => {
    expect(founds(sectionsOf(electrical, BOAT))).toEqual([
      ['Batteries', 'electrical.batteries.house', 'electrical.batteries.starter'],
      ['Solar', 'electrical.solar.1'],
      ['Alternators', 'electrical.alternators.main']
    ])
    // Each kind is drawn by a widget of its own kind, which is what names it.
    expect(sectionsOf(electrical, BOAT)[2]!.widgets[0]!.widget).toBe('alternator')
    expect(countFor(electrical, BOAT)).toBe(4)
    expect(countFor(presetOf('engines')!, BOAT)).toBe(0)
  })

  it('makes a widget about each device, known by where it was found', () => {
    const [batteries] = sectionsOf(electrical, BOAT)
    expect(batteries!.widgets[0]).toEqual({
      type: 'widget',
      id: 'electrical:electrical.batteries.house',
      widget: 'battery',
      size: '2x1',
      root: 'electrical.batteries.house'
    })
  })

  it('finds values in the order the page names them', () => {
    const sailing = sectionsOf(presetOf('sailing')!, BOAT)
    expect(founds(sailing)).toEqual([
      ['Wind', 'environment.wind.angleApparent', 'environment.wind.speedApparent'],
      ['Speed and heading', 'navigation.speedOverGround']
    ])
    expect(sailing[0]!.widgets[0]).toMatchObject({
      widget: 'number',
      paths: { value: { path: 'environment.wind.angleApparent' } }
    })
  })

  it('shows a value once, from the first of its paths the boat reports', () => {
    const underway = presetOf('underway')!
    const both = [item('environment.depth.belowKeel'), item('environment.depth.belowTransducer'), ...BOAT]
    expect(founds(sectionsOf(underway, both))).toEqual([
      ['Readings', 'navigation.speedOverGround', 'environment.depth.belowTransducer', 'environment.wind.speedApparent']
    ])
    const quiet = [item('environment.depth.belowTransducer', null), item('environment.depth.belowSurface', null)]
    const depth = (items: Item[]) => founds(sectionsOf(underway, items))[0]![1]
    expect(depth([...quiet, item('environment.depth.belowKeel')])).toBe('environment.depth.belowKeel')
    expect(depth(quiet)).toBe('environment.depth.belowTransducer')
    // A chart is something to show, so the page is offered on a boat that reports nothing yet.
    const chart = { id: 'chart', name: 'Chart', open: '/chart/' }
    expect(countFor(underway, [])).toBe(0)
    expect(countFor(underway, [], chart)).toBe(1)
    expect(countFor(electrical, [], chart)).toBe(0)
  })

  it('keeps a value hidden when it is found at another of its paths', () => {
    const underway = presetOf('underway')!
    const keel = item('environment.depth.belowKeel')
    const page = hideFound({ items: [], preset: 'underway' }, keel.path)
    const [section] = sectionsOf(underway, [keel, item('environment.depth.belowTransducer')], page)
    expect(section!.widgets).toEqual([])
    expect(section!.hidden).toBe(1)
  })

  it('hides what someone hid, and shows it all again', () => {
    const page = hideFound({ items: [], preset: 'tanks' }, 'tanks.freshWater.0')
    expect(founds(sectionsOf(tanks, BOAT, page))).toEqual([
      ['Fuel', 'tanks.fuel.0'],
      ['Fresh water', 'tanks.freshWater.1']
    ])
    expect(sectionsOf(tanks, BOAT, page)[1]!.hidden).toBe(1)
    expect(hideFound(page)).toEqual({ items: [], preset: 'tanks' })
    expect(changesOf(hideFound(page, 'tanks.freshWater.0')).hidden.size).toBe(1)
    // What is hidden keeps its place while the others are moved around it.
    const ordered = { ...page, order: ['tanks.freshWater.0', 'tanks.freshWater.1'] }
    const moved = shiftFound(tanks, [...BOAT, item('tanks.fuel.1.currentLevel')], ordered, 'tanks.fuel.1', -1)
    expect(founds(sectionsOf(tanks, BOAT, hideFound(moved)))[1]).toEqual([
      'Fresh water',
      'tanks.freshWater.0',
      'tanks.freshWater.1'
    ])
  })

  it('keeps a size someone chose', () => {
    const page = resizeFound({ items: [], preset: 'tanks' }, 'tanks.fuel.0', '2x1')
    expect(sectionsOf(tanks, BOAT, page)[0]!.widgets[0]!.size).toBe('2x1')
    expect(sectionsOf(tanks, BOAT, page)[1]!.widgets[0]!.size).toBe('1x2')
    // A size the widget doesn't come in is as good as none.
    const odd = { items: [], sizes: { 'tanks.fuel.0': '9x9' } }
    expect(sectionsOf(tanks, BOAT, odd)[0]!.widgets[0]!.size).toBe('1x2')
  })

  it('moves a widget among its kind, and puts what the boat reports later at the end', () => {
    const page = shiftFound(tanks, BOAT, { items: [], preset: 'tanks' }, 'tanks.freshWater.1', -1)
    expect(founds(sectionsOf(tanks, BOAT, page))[1]).toEqual([
      'Fresh water',
      'tanks.freshWater.1',
      'tanks.freshWater.0'
    ])
    const later = [...BOAT, item('tanks.freshWater.2.currentLevel')]
    expect(founds(sectionsOf(tanks, later, page))[1]!.at(-1)).toBe('tanks.freshWater.2')
    // The first of its kind has nowhere earlier to go.
    expect(shiftFound(tanks, BOAT, page, 'tanks.freshWater.1', -1)).toBe(page)
  })

  it('reads what was saved without trusting its shape', () => {
    const page = { items: [], hidden: 'all', order: [3, 'tanks.fuel.0'], sizes: [] }
    expect(changesOf(page)).toEqual({ hidden: new Set(), order: ['tanks.fuel.0'], sizes: {} })
    expect(presetOf(3)).toBeUndefined()
    expect(presetOf('later-version')).toBeUndefined()
  })

  it('becomes an ordinary page of the widgets it shows', () => {
    const page = hideFound({ id: 'x1', name: 'Tanks', items: [], preset: 'tanks' }, 'tanks.fuel.0')
    const own = ownPage(tanks, BOAT, page)
    expect(own).toMatchObject({ id: 'x1', name: 'Tanks' })
    expect(own).not.toHaveProperty('preset')
    expect(own).not.toHaveProperty('hidden')
    expect(own.items.map((each) => (each as WidgetItem).root)).toEqual(['tanks.freshWater.0', 'tanks.freshWater.1'])
    // Each is a widget of its own from here, so the page made someone's own twice shares no id with the first.
    const again = ownPage(tanks, BOAT, page)
    expect(new Set([...own.items, ...again.items].map((each) => each.id)).size).toBe(4)
  })
})
