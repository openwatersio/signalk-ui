import { pageIds } from '@/home/layout'
import type { Item } from '@/data/model'
import {
  ESSENTIALS,
  newId,
  pathFor,
  type App,
  type LayoutItem,
  type LayoutPage,
  type Size,
  type WidgetItem
} from '@/home/model'
import { typeOf } from '@/widgets/catalog'
import { devicesOf } from '@/widgets/slots'
import { NEW_SPACING } from './spacing'

/**
 * One rule of a template: where to look, and which widget to make for what is found. With `slot`, each path
 * found fills that slot of a widget. Without, each is a device, and the widget's slots are the paths under it.
 */
export interface Rule {
  /**
   * A path, where `*` stands for one part of it. A list looks in several places. With `slot`, a list inside the list
   * is several paths for one thing, which is shown from one of them. See `pathFor`.
   */
  each: string | (string | string[])[]
  widget: string
  size?: Size
  slot?: string
}

/**
 * A template for a page: it looks at what the boat reports and makes a widget for everything it finds. The page it makes
 * is an ordinary one. See docs/specs/home.md.
 */
export interface Template {
  id: string
  name: string
  icon: string
  /** What it shows, where pages are chosen from. */
  description: string
  /** Whether the page has a chart, in a frame, when the boat has a chart app. */
  hasChart?: boolean
  /** Whether a new Home has the page, without anyone adding it. */
  isThereAtFirst?: boolean
  rules: Rule[]
}

export const TEMPLATES: Template[] = [
  {
    id: 'underway',
    isThereAtFirst: true,
    name: 'Underway',
    icon: 'sailboat',
    description: 'A chart, with speed, depth, wind and course beside it.',
    hasChart: true,
    rules: [
      {
        each: [ESSENTIALS.speed, ESSENTIALS.depth, ESSENTIALS.wind, ESSENTIALS.course],
        widget: 'number',
        size: '2x1',
        slot: 'value'
      }
    ]
  },
  {
    id: 'electrical',
    isThereAtFirst: true,
    name: 'Electrical',
    icon: 'battery',
    description: 'Every battery, solar charger, charger and alternator on board.',
    rules: [
      { each: 'electrical.batteries.*', widget: 'battery', size: '2x1' },
      { each: 'electrical.solar.*', widget: 'solar-charger', size: '2x1' },
      { each: 'electrical.chargers.*', widget: 'charger', size: '2x1' },
      { each: 'electrical.alternators.*', widget: 'alternator', size: '2x1' }
    ]
  },
  {
    id: 'tanks',
    isThereAtFirst: true,
    name: 'Tanks',
    icon: 'droplet',
    description: 'How full each tank is, by what it holds.',
    rules: [
      { each: 'tanks.fuel.*', widget: 'tank', size: '1x2' },
      { each: 'tanks.freshWater.*', widget: 'tank', size: '1x2' },
      { each: ['tanks.wasteWater.*', 'tanks.blackWater.*'], widget: 'tank', size: '1x2' },
      {
        each: ['tanks.liveWell.*', 'tanks.lubrication.*', 'tanks.gas.*', 'tanks.ballast.*', 'tanks.baitWell.*'],
        widget: 'tank',
        size: '1x2'
      }
    ]
  },
  {
    id: 'engines',
    isThereAtFirst: true,
    name: 'Engines',
    icon: 'engine',
    description: 'Revolutions, temperature and oil pressure for each engine.',
    rules: [{ each: 'propulsion.*', widget: 'engine', size: '2x2' }]
  },
  {
    id: 'sailing',
    name: 'Sailing',
    icon: 'wind',
    description: 'Wind, speed, heading and depth.',
    rules: [
      {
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
        each: ['environment.depth.belowTransducer', 'environment.depth.belowKeel', 'environment.depth.belowSurface'],
        widget: 'number',
        slot: 'value'
      }
    ]
  }
]

export const templateOf = (id: unknown) => TEMPLATES.find((template) => template.id === id)

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** What someone changed on a page saved by the name of its template, where it holds what it should. */
export function changesOf(page: LayoutPage) {
  const sizes = isRecord(page.sizes) ? page.sizes : {}
  return { hidden: new Set(strings(page.hidden)), order: strings(page.order), sizes }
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

/** The widgets a template makes on this boat, in its order. A page saved by its template's name has changes of its own to it. */
export function widgetsFor(
  { id, rules }: Template,
  items: readonly Item[],
  page: LayoutPage = { items: [] }
): WidgetItem[] {
  const { hidden, order, sizes } = changesOf(page)
  const place = (found: string) => (order.includes(found) ? order.indexOf(found) : order.length)
  const taken = new Set<string>()
  return rules.flatMap((rule) => {
    // Something two rules both find is shown by the first.
    const all = findFor(rule, items).filter(({ found }) => !taken.has(found) && !!taken.add(found))
    return (
      all
        // Hidden at one path it stays hidden, whichever of its paths it is found at now.
        .filter(({ paths }) => !paths.some((path) => hidden.has(path)))
        .map(({ found }, index) => ({ found, index }))
        .sort((a, b) => place(a.found) - place(b.found) || a.index - b.index)
        .map(({ found }): WidgetItem => ({
          type: 'widget',
          // Known by where it was found, so it is the same widget each time this is worked out.
          id: `${id}:${found}`,
          widget: rule.widget,
          // A size is kept only if the widget still comes in it.
          size: typeOf(rule.widget)?.sizes.includes(sizes[found] as Size) ? (sizes[found] as Size) : rule.size,
          ...(rule.slot ? { paths: { [rule.slot]: { path: found } } } : { root: found })
        }))
    )
  })
}

/** What a page made from a template has on it on this boat, every item with an id of its own. */
export const itemsFor = (template: Template, items: readonly Item[], chart?: App): LayoutItem[] => [
  ...(template.hasChart && chart ? [{ type: 'frame' as const, id: newId(), app: chart.id }] : []),
  ...widgetsFor(template, items).map((widget) => ({ ...widget, id: newId() }))
]

/**
 * A page saved by its template's name, as the ordinary page it stands for on this boat: what the template finds, then what
 * was added to it. Any other page is already one.
 */
export function asOrdinary(page: LayoutPage, items: readonly Item[], pageId = page.id): LayoutPage {
  const found = templateOf(page.preset)
  if (!found) return page
  const { preset: _, hidden: __, order: ___, sizes: ____, ...rest } = page
  // Named for the page as well, since a page made from the same template can have the same widgets.
  const widgets = widgetsFor(found, items, page).map((widget) => ({
    ...widget,
    id: `${pageId}:${widget.id}`
  }))
  return { ...rest, items: [...widgets, ...page.items] }
}

/**
 * The pages to save when `next` was made by changing `from`, which are the ordinary pages `saved` stands for. A page that
 * wasn't changed stays as it was saved: made ordinary, it would lose whatever happens not to report right now, such as
 * the engine of a boat at the dock. Its name, icon and spacing are its own, so one can have others and still be worked out.
 */
export function pagesToSave(next: LayoutPage[], from: LayoutPage[], saved: LayoutPage[]): LayoutPage[] {
  const ids = pageIds(from)
  return next.map((page, index) => {
    const at = ids.indexOf(page.id ?? pageIds(next)[index]!)
    const was = saved[at]
    const { id, name, icon, spacing, ...rest } = page
    const { id: _, name: __, icon: ___, spacing: ____, ...before } = from[at] ?? { items: [] }
    if (!was?.preset || JSON.stringify(rest) !== JSON.stringify(before)) return page
    const { name: _____, icon: ______, spacing: _______, ...kept } = was
    return {
      ...kept,
      ...(id && { id }),
      ...(name !== undefined && { name }),
      ...(icon !== undefined && { icon }),
      ...(spacing !== undefined && { spacing })
    }
  })
}

/** The pages a Home nobody has arranged has after its first, from what the boat has now. */
export function startPages(items: readonly Item[], chart?: App): LayoutPage[] {
  return TEMPLATES.filter(({ isThereAtFirst }) => isThereAtFirst).flatMap((template) => {
    const made: LayoutItem[] = [
      // Known by its template, so it is the same frame each time this is worked out, and its app keeps running.
      ...(template.hasChart && chart ? [{ type: 'frame' as const, id: `${template.id}:chart`, app: chart.id }] : []),
      ...widgetsFor(template, items)
    ]
    return made.length
      ? [{ id: template.id, name: template.name, icon: template.icon, spacing: NEW_SPACING, items: made }]
      : []
  })
}
