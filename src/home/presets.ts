import type { Item } from '@/data/model'
import { ESSENTIALS, pathFor, type App, type LayoutPage, type Size, type WidgetItem } from '@/home/model'
import { typeOf } from '@/widgets/catalog'
import { devicesOf, newWidget, rootOf } from '@/widgets/slots'

/**
 * One rule of a ready-made page: where to look, and which widget to make for what is found. With `slot`, each path
 * found fills that slot of a widget. Without, each is a device, and the widget's slots are the paths under it.
 */
export interface Rule {
  title: string
  /**
   * A path, where `*` stands for one part of it. A list looks in several places. With `slot`, a list inside the list
   * is several paths for one thing, which is shown from one of them. See `pathFor`.
   */
  each: string | (string | string[])[]
  widget: string
  size?: Size
  slot?: string
}

/** A page that looks at what the boat reports and lays out a widget for everything it finds. See docs/specs/home.md. */
export interface Preset {
  preset: string
  name: string
  icon: string
  /** What it shows, where pages are chosen from. */
  description: string
  /** The page is led by a chart, with what it finds beside it in a fixed arrangement. */
  hasChart?: boolean
  sections: Rule[]
}

export const PRESETS: Preset[] = [
  {
    preset: 'underway',
    name: 'Underway',
    icon: 'sailboat',
    description: 'A chart, with speed, depth, wind and course beside it.',
    hasChart: true,
    sections: [
      {
        title: 'Readings',
        each: [ESSENTIALS.speed, ESSENTIALS.depth, ESSENTIALS.wind, ESSENTIALS.course],
        widget: 'number',
        slot: 'value'
      }
    ]
  },
  {
    preset: 'electrical',
    name: 'Electrical',
    icon: 'battery',
    description: 'Every battery, solar charger, charger and alternator on board.',
    sections: [
      { title: 'Batteries', each: 'electrical.batteries.*', widget: 'battery', size: '2x1' },
      { title: 'Solar', each: 'electrical.solar.*', widget: 'solar-charger', size: '2x1' },
      { title: 'Chargers', each: 'electrical.chargers.*', widget: 'charger', size: '2x1' },
      { title: 'Alternators', each: 'electrical.alternators.*', widget: 'alternator', size: '2x1' }
    ]
  },
  {
    preset: 'tanks',
    name: 'Tanks',
    icon: 'droplet',
    description: 'How full each tank is, by what it holds.',
    sections: [
      { title: 'Fuel', each: 'tanks.fuel.*', widget: 'tank', size: '1x2' },
      { title: 'Fresh water', each: 'tanks.freshWater.*', widget: 'tank', size: '1x2' },
      { title: 'Waste', each: ['tanks.wasteWater.*', 'tanks.blackWater.*'], widget: 'tank', size: '1x2' },
      {
        title: 'Other',
        each: ['tanks.liveWell.*', 'tanks.lubrication.*', 'tanks.gas.*', 'tanks.ballast.*', 'tanks.baitWell.*'],
        widget: 'tank',
        size: '1x2'
      }
    ]
  },
  {
    preset: 'engines',
    name: 'Engines',
    icon: 'engine',
    description: 'Revolutions, temperature and oil pressure for each engine.',
    sections: [{ title: 'Engines', each: 'propulsion.*', widget: 'engine', size: '2x2' }]
  },
  {
    preset: 'sailing',
    name: 'Sailing',
    icon: 'wind',
    description: 'Wind, speed, heading and depth.',
    sections: [
      {
        title: 'Wind',
        each: [
          'environment.wind.angleApparent',
          'environment.wind.speedApparent',
          'environment.wind.angleTrueWater',
          'environment.wind.speedTrue',
          'environment.wind.directionTrue'
        ],
        widget: 'number',
        slot: 'value'
      },
      {
        title: 'Speed and heading',
        each: [
          'navigation.speedOverGround',
          'navigation.speedThroughWater',
          'navigation.courseOverGroundTrue',
          'navigation.headingTrue',
          'navigation.headingMagnetic',
          'performance.velocityMadeGood'
        ],
        widget: 'number',
        slot: 'value'
      },
      {
        title: 'Depth',
        each: ['environment.depth.belowTransducer', 'environment.depth.belowKeel', 'environment.depth.belowSurface'],
        widget: 'number',
        slot: 'value'
      }
    ]
  }
]

export const presetOf = (id: unknown) => PRESETS.find((preset) => preset.preset === id)

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** What someone changed on a ready-made page, where it holds what it should. */
export function changesOf(page: LayoutPage) {
  const sizes = isRecord(page.sizes) ? page.sizes : {}
  return { hidden: new Set(strings(page.hidden)), order: strings(page.order), sizes }
}

export interface Section {
  title: string
  /** What was found, as widgets. Each is known by where it was found, so a choice made about it is kept. */
  widgets: WidgetItem[]
  /** How many more were found and then hidden. */
  hidden: number
}

/**
 * What a rule finds on this boat: the devices or values it names, in a steady order. Each comes with every path it could
 * have been found at.
 */
function findFor(rule: Rule, items: readonly Item[]): { found: string; paths: string[] }[] {
  const type = typeOf(rule.widget)
  if (!type) return []
  if (!rule.slot) return devicesOf(type, items, [rule.each].flat(2)).map((found) => ({ found, paths: [found] }))
  // A value stands for itself, and is shown in the order the rule names it.
  const byPath = new Map(items.map((item) => [item.path, item]))
  return [rule.each].flat().flatMap((each) => {
    const paths = [each].flat()
    const found = pathFor(paths, byPath)
    return found ? [{ found, paths }] : []
  })
}

/** The widget a rule makes for one thing it found. */
export const widgetFor = (preset: Preset, rule: Rule, found: string, size?: unknown): WidgetItem => ({
  type: 'widget',
  id: `${preset.preset}:${found}`,
  widget: rule.widget,
  // A size is kept only if the widget still comes in it.
  size: typeOf(rule.widget)?.sizes.includes(size as Size) ? (size as Size) : rule.size,
  ...(rule.slot ? { paths: { [rule.slot]: { path: found } } } : { root: found })
})

/** What a widget on a ready-made page was made for: the device or value it was found at. */
export const foundAt = (item: WidgetItem) => rootOf(item) ?? Object.values(item.paths ?? {})[0]?.path ?? ''

/**
 * What a ready-made page shows on this boat, section by section. It is worked out from what the boat reports each
 * time, so a device added later appears and one that is gone leaves. A section that finds nothing is left out.
 */
export function sectionsOf(preset: Preset, items: readonly Item[], page: LayoutPage = { items: [] }): Section[] {
  const { hidden, order, sizes } = changesOf(page)
  const place = (found: string) => (order.includes(found) ? order.indexOf(found) : order.length)
  const taken = new Set<string>()
  return preset.sections.flatMap((rule) => {
    // Something two rules both find is shown by the first.
    const all = findFor(rule, items).filter(({ found }) => !taken.has(found) && !!taken.add(found))
    if (!all.length) return []
    const shown = all
      // Hidden at one path it stays hidden, whichever of its paths it is found at now.
      .filter(({ paths }) => !paths.some((path) => hidden.has(path)))
      .map(({ found }, index) => ({ found, index }))
      .sort((a, b) => place(a.found) - place(b.found) || a.index - b.index)
    return [
      {
        title: rule.title,
        widgets: shown.map(({ found }) => widgetFor(preset, rule, found, sizes[found])),
        hidden: all.length - shown.length
      }
    ]
  })
}

/** How many things a ready-made page would show on this boat. One that would show nothing isn't offered. */
export const countFor = (preset: Preset, items: readonly Item[], chart?: App) =>
  sectionsOf(preset, items).reduce((count, section) => count + section.widgets.length, preset.hasChart && chart ? 1 : 0)

/**
 * The page as an ordinary one, with its widgets as they stand and what was added to it after them. It then stops
 * keeping up with the boat.
 */
export function ownPage(preset: Preset, items: readonly Item[], page: LayoutPage): LayoutPage {
  const { preset: _, hidden: __, order: ___, sizes: ____, ...rest } = page
  const widgets = sectionsOf(preset, items, page).flatMap((section) => section.widgets)
  // Each becomes a widget of its own with an id of its own, as one added by hand has. The same page can be added
  // and made someone's own again, and two widgets on Home never share an id.
  const own = widgets.map((widget) => ({ ...widget, id: newWidget(typeOf(widget.widget)!).id }))
  return { ...rest, items: [...own, ...page.items] }
}

/** A ready-made page with one of the things it found hidden, or every one of them shown again. */
export const hideFound = (page: LayoutPage, found?: string): LayoutPage => {
  const { hidden: _, ...rest } = page
  return found ? { ...page, hidden: [...new Set([...changesOf(page).hidden, found])] } : rest
}

/** A ready-made page with one of its widgets at another size. */
export const resizeFound = (page: LayoutPage, found: string, size: Size): LayoutPage => ({
  ...page,
  sizes: { ...changesOf(page).sizes, [found]: size }
})

/** A ready-made page with one of its widgets moved a place earlier or later among those in its section. */
export function shiftFound(preset: Preset, items: readonly Item[], page: LayoutPage, found: string, by: 1 | -1) {
  const { hidden } = changesOf(page)
  // Everything found has a place, hidden or not, so what is hidden comes back where it was.
  const sections = sectionsOf(preset, items, hideFound(page)).map((section) => section.widgets.map(foundAt))
  const within = sections.find((section) => section.includes(found))
  if (!within) return page
  const from = within.indexOf(found)
  let to = from + by
  // It changes places with the next one that shows.
  while (hidden.has(within[to] ?? '')) to += by
  const other = within[to]
  if (other === undefined) return page
  within[to] = found
  within[from] = other
  // Every place is written down, so what the boat reports later joins at the end and moves nothing.
  return { ...page, order: sections.flat() }
}
