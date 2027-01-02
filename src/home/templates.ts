import { pageIds } from '@/home/layout'
import { inCodeOrder } from '@/lib/names'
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
import { withPlace } from './grids'
import { WIDE, type Place } from './places'
import { cut, share } from './share'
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
  /** Whether a new Home has the page, without anyone adding it. */
  isThereAtFirst?: boolean
  /** What is on it, and how it shares the dashboard on a screen that shows places. */
  body: Part
}

/**
 * A part of a dashboard, in the words of a widget's own body. A stack shares its room among its children by their `grow`.
 * What the boat has nothing for takes no room, so the others get it. The widgets that rules find share theirs evenly, and
 * are all of one size.
 */
export type Part = { grow?: number } & (
  { is: 'stack'; direction: 'row' | 'column'; children: Part[] } | { is: 'chart' } | { is: 'widgets'; rules: Rule[] }
)

/** The parts that aren't stacks, in order. */
const partsOf = (part: Part): Exclude<Part, { is: 'stack' }>[] =>
  part.is === 'stack' ? part.children.flatMap(partsOf) : [part]
export const rulesOf = ({ body }: Template) =>
  partsOf(body).flatMap((part) => (part.is === 'widgets' ? part.rules : []))
const canHaveChart = ({ body }: Template) => partsOf(body).some((part) => part.is === 'chart')

export const TEMPLATES: Template[] = [
  {
    id: 'underway',
    isThereAtFirst: true,
    name: 'Underway',
    icon: 'sailboat',
    description: 'A chart, with speed, depth, wind and course beside it.',
    body: {
      is: 'stack',
      direction: 'row',
      children: [
        { is: 'chart', grow: 3 },
        {
          is: 'widgets',
          rules: [
            {
              each: [ESSENTIALS.speed, ESSENTIALS.depth, ESSENTIALS.wind, ESSENTIALS.course],
              widget: 'number',
              size: '2x1',
              slot: 'value'
            }
          ]
        }
      ]
    }
  },
  {
    id: 'electrical',
    isThereAtFirst: true,
    name: 'Electrical',
    icon: 'battery',
    description: 'Every battery, solar charger, charger and alternator on board.',
    body: {
      is: 'widgets',
      rules: [
        { each: 'electrical.batteries.*', widget: 'battery', size: '2x1' },
        { each: 'electrical.solar.*', widget: 'solar-charger', size: '2x1' },
        { each: 'electrical.chargers.*', widget: 'charger', size: '2x1' },
        { each: 'electrical.alternators.*', widget: 'alternator', size: '2x1' }
      ]
    }
  },
  {
    id: 'tanks',
    isThereAtFirst: true,
    name: 'Tanks',
    icon: 'droplet',
    description: 'How full each tank is, by what it holds.',
    body: {
      is: 'widgets',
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
    }
  },
  {
    id: 'engines',
    isThereAtFirst: true,
    name: 'Engines',
    icon: 'engine',
    description: 'Revolutions, temperature and oil pressure for each engine.',
    body: { is: 'widgets', rules: [{ each: 'propulsion.*', widget: 'engine', size: '2x2' }] }
  },
  {
    id: 'sailing',
    name: 'Sailing',
    icon: 'wind',
    description: 'Wind, speed, heading and depth.',
    body: {
      is: 'stack',
      direction: 'column',
      children: [
        {
          is: 'widgets',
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
            }
          ]
        },
        {
          is: 'widgets',
          rules: [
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
            }
          ]
        },
        {
          is: 'widgets',
          rules: [
            {
              each: [
                'environment.depth.belowTransducer',
                'environment.depth.belowKeel',
                'environment.depth.belowSurface'
              ],
              widget: 'number',
              slot: 'value'
            }
          ]
        }
      ]
    }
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

const ORDER = new Intl.Collator('en', { numeric: true })

/**
 * What a rule finds on this boat: the devices or values it names, in a steady order. Each comes with every path it could
 * have been found at.
 */
function findFor(rule: Rule, items: readonly Item[]): { found: string; paths: string[] }[] {
  const type = typeOf(rule.widget)
  if (!type) return []
  if (!rule.slot) {
    // Devices come in the order they were first heard, which another start of the server changes. Here they come by
    // the kind the rule names first, then by name.
    const kinds = [rule.each].flat(2).map((each) => each.slice(0, each.indexOf('*')))
    const kindOf = (found: string) => kinds.findIndex((kind) => found.startsWith(kind))
    return (
      devicesOf(type, items, [rule.each].flat(2))
        // Two names that differ only in how a number is written count as equal by name.
        .toSorted((a, b) => kindOf(a) - kindOf(b) || ORDER.compare(a, b) || inCodeOrder(a, b))
        .map((found) => ({ found, paths: [found] }))
    )
  }
  // A value stands for itself, and is shown in the order the rule names it.
  const byPath = new Map(items.map((item) => [item.path, item]))
  return [rule.each].flat().flatMap((each) => {
    const paths = [each].flat()
    const found = pathFor(paths, byPath)
    return found ? [{ found, paths }] : []
  })
}

/** The widgets each rule of a template makes on this boat. A page saved by its template's name has changes of its own to them. */
function foundBy(
  template: Template,
  items: readonly Item[],
  page: LayoutPage = { items: [] }
): Map<Rule, WidgetItem[]> {
  const { id } = template
  const { hidden, order, sizes } = changesOf(page)
  const place = (found: string) => (order.includes(found) ? order.indexOf(found) : order.length)
  const taken = new Set<string>()
  const made = new Map<Rule, WidgetItem[]>()
  for (const rule of rulesOf(template)) {
    // Something two rules both find is shown by the first.
    const all = findFor(rule, items).filter(({ found }) => !taken.has(found) && !!taken.add(found))
    made.set(
      rule,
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
  }
  return made
}

/** The widgets a template makes on this boat, in its order and without places. */
export const widgetsFor = (template: Template, items: readonly Item[], page?: LayoutPage): WidgetItem[] =>
  [...foundBy(template, items, page).values()].flat()

/**
 * Everything a template makes on this boat, each in its place, a dashboard at a time: what one doesn't hold goes on the
 * next. Each is known by where it was found, so it is the same each time this is worked out.
 */
export function dashboardsFor(template: Template, items: readonly Item[], chart?: App): LayoutItem[][] {
  const left = foundBy(template, items)
  let hasChart = !!chart && canHaveChart(template)
  const has = (part: Part): boolean =>
    part.is === 'stack'
      ? part.children.some(has)
      : part.is === 'chart'
        ? hasChart
        : part.rules.some((rule) => left.get(rule)!.length)
  const fill = (part: Part, place: Place): LayoutItem[] => {
    if (part.is === 'stack') {
      const children = part.children.filter(has)
      const shares = children.map(({ grow = 1 }) => grow)
      const [column, row, width, height] = place
      return part.direction === 'row'
        ? cut(column, width, shares).flatMap(([start, length], at) => fill(children[at]!, [start, row, length, height]))
        : cut(row, height, shares).flatMap(([start, length], at) => fill(children[at]!, [column, start, width, length]))
    }
    if (part.is === 'chart')
      return [withPlace<LayoutItem>({ type: 'frame', id: `${template.id}:chart`, app: chart!.id }, WIDE, place)]
    const widgets = part.rules.flatMap((rule) => left.get(rule)!)
    const { size = '1x1' } = part.rules[0]!
    const each = widgets.map(({ widget }) => typeOf(widget)?.sizes ?? [])
    const sizes = (each[0] ?? []).filter((one) => each.every((its) => its.includes(one)))
    const places = share(widgets.length, size, sizes, place)
    const placed = widgets.slice(0, places.length).map((widget, at) => withPlace(widget, WIDE, places[at]!))
    const ids = new Set(placed.map(({ id }) => id))
    for (const rule of part.rules)
      left.set(
        rule,
        left.get(rule)!.filter(({ id }) => !ids.has(id))
      )
    return placed
  }
  const made: LayoutItem[][] = []
  while (has(template.body)) {
    const next = fill(template.body, [0, 0, WIDE.columns, WIDE.rows])
    // Nothing that is left fits a whole dashboard.
    if (!next.length) break
    made.push(next)
    hasChart = false
  }
  return made
}

/** What a template made, with ids of its own, to be added beside others made from the same one. */
export const withNewIds = (items: LayoutItem[]): LayoutItem[] => items.map((item) => ({ ...item, id: newId() }))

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
export const startPages = (items: readonly Item[], chart?: App): LayoutPage[] =>
  TEMPLATES.filter(({ isThereAtFirst }) => isThereAtFirst).flatMap((template) =>
    dashboardsFor(template, items, chart).map((made, index) => ({
      // One that takes what the first doesn't hold is called by where it is, as after any dashboard that is full.
      ...(index
        ? { id: `${template.id}-${index + 1}` }
        : { id: template.id, name: template.name, icon: template.icon }),
      spacing: NEW_SPACING,
      items: made
    }))
  )
