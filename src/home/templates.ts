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
import { inCodeOrder } from '@/lib/names'
import { typeOf } from '@/widgets/catalog'
import { devicesOf } from '@/widgets/slots'
import { COLUMNS, ROWS, type Place } from './places'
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
  | { is: 'stack'; direction: 'row' | 'column'; children: Part[] }
  | { is: 'chart' }
  // The icon of every app.
  | { is: 'apps' }
  // `most` is how many it shows, for devices that have a template of their own to show the others. Its rules take turns.
  | { is: 'widgets'; rules: Rule[]; most?: number }
)

/** The parts that aren't stacks, in order. */
const partsOf = (part: Part): Exclude<Part, { is: 'stack' }>[] =>
  part.is === 'stack' ? part.children.flatMap(partsOf) : [part]
export const rulesOf = ({ body }: Template) =>
  partsOf(body).flatMap((part) => (part.is === 'widgets' ? part.rules : []))
const canHaveChart = ({ body }: Template) => partsOf(body).some((part) => part.is === 'chart')

/** The value at the first of these paths that the boat reports, in one widget. */
const value = (paths: string[], size: Size, widget = 'number'): Part => ({
  is: 'widgets',
  rules: [{ each: [paths], widget, size, slot: 'value' }]
})

export const TEMPLATES: Template[] = [
  {
    // What a Home nobody has arranged opens on.
    id: 'home',
    isThereAtFirst: true,
    name: 'Home',
    icon: 'home',
    description: 'Batteries, wind, depth, speed, course and tanks, and the boat’s apps.',
    body: {
      is: 'stack',
      direction: 'column',
      children: [
        {
          is: 'stack',
          direction: 'row',
          grow: 6,
          children: [
            { is: 'widgets', most: 2, rules: [{ each: 'electrical.batteries.*', widget: 'battery', size: '2x1' }] },
            value(['environment.wind.angleApparent'], '2x2', 'gauge'),
            {
              is: 'stack',
              direction: 'column',
              children: [value(ESSENTIALS.depth, '2x1'), value(ESSENTIALS.wind, '2x1')]
            }
          ]
        },
        {
          is: 'stack',
          direction: 'row',
          grow: 6,
          children: [
            value(ESSENTIALS.speed, '2x1'),
            value(ESSENTIALS.course, '2x1'),
            {
              is: 'widgets',
              grow: 2,
              most: 4,
              rules: [
                { each: 'tanks.fuel.*', widget: 'tank', size: '1x2' },
                { each: 'tanks.freshWater.*', widget: 'tank', size: '1x2' }
              ]
            }
          ]
        },
        { is: 'apps', grow: 4 }
      ]
    }
  },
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
        { is: 'chart', grow: 2 },
        {
          is: 'stack',
          direction: 'column',
          children: [
            {
              is: 'stack',
              direction: 'row',
              grow: 4,
              children: [value(ESSENTIALS.speed, '2x1'), value(ESSENTIALS.depth, '2x1')]
            },
            { ...value(['environment.wind.angleApparent'], '2x2', 'gauge'), grow: 8 },
            {
              is: 'stack',
              direction: 'row',
              grow: 4,
              children: [value(ESSENTIALS.wind, '2x1'), value(ESSENTIALS.course, '2x1')]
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

/** The icons of these apps, in rows from the top of a place. The rows it doesn't hold go under it, and the dashboard scrolls. */
function iconsIn(apps: readonly App[], [column, row, width, height]: Place): LayoutItem[] {
  const across = apps.length * 4 > width ? 3 : 4
  const down = Math.min(height, 4)
  const each = Math.floor(width / across)
  return apps.map(({ id }, at) => ({
    type: 'app',
    id,
    place: [column + (at % each) * across, row + Math.floor(at / each) * down, across, down]
  }))
}

const ORDER = new Intl.Collator('en', { numeric: true })

/**
 * Everything a template makes on this boat, each in its place, a dashboard at a time: what one doesn't hold goes on the
 * next. Each is known by where it was found, so it is the same each time this is worked out.
 */
export function dashboardsFor(
  template: Template,
  items: readonly Item[],
  chart?: App,
  apps: readonly App[] = []
): LayoutItem[][] {
  const left = foundBy(template, items)
  // Devices come in the order they were first heard, which another start of the server changes. A rule's own order stays.
  for (const [rule, widgets] of left) {
    if (rule.slot) continue
    const kinds = [rule.each].flat(2).map((each) => each.slice(0, each.indexOf('*')))
    const kindOf = ({ root = '' }: WidgetItem) => kinds.findIndex((kind) => root.startsWith(kind))
    const inOrder = (a: WidgetItem, b: WidgetItem) =>
      kindOf(a) - kindOf(b) ||
      ORDER.compare(a.root ?? '', b.root ?? '') ||
      // The numbers in 1 and 01 are equal.
      inCodeOrder(a.root ?? '', b.root ?? '')
    left.set(rule, widgets.toSorted(inOrder))
  }
  for (const part of partsOf(template.body)) {
    if (part.is !== 'widgets' || part.most === undefined) continue
    const turns = part.rules.flatMap((rule) => left.get(rule)!.map((widget, turn) => ({ widget, turn })))
    const shown = new Set(
      turns
        .toSorted((a, b) => a.turn - b.turn)
        .slice(0, part.most)
        .map(({ widget }) => widget)
    )
    for (const rule of part.rules)
      left.set(
        rule,
        left.get(rule)!.filter((widget) => shown.has(widget))
      )
  }
  let hasChart = !!chart && canHaveChart(template)
  let hasApps = apps.length > 0
  const has = (part: Part): boolean =>
    part.is === 'stack'
      ? part.children.some(has)
      : part.is === 'chart'
        ? hasChart
        : part.is === 'apps'
          ? hasApps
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
    if (part.is === 'chart') return [{ type: 'frame', id: `${template.id}:chart`, app: chart!.id, place: [...place] }]
    if (part.is === 'apps') return iconsIn(apps, place)
    const widgets = part.rules.flatMap((rule) => left.get(rule)!)
    const { size = '1x1' } = part.rules[0]!
    const each = widgets.map(({ widget }) => typeOf(widget)?.sizes ?? [])
    const sizes = (each[0] ?? []).filter((one) => each.every((its) => its.includes(one)))
    const places = share(widgets.length, size, sizes, place)
    const placed = widgets.slice(0, places.length).map((widget, at) => ({ ...widget, place: [...places[at]!] }))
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
    const next = fill(template.body, [0, 0, COLUMNS, ROWS])
    // Nothing that is left fits a whole dashboard.
    if (!next.length) break
    // In the order they are read in, which a phone shows them in.
    const at = ({ place }: LayoutItem) => place as Place
    made.push(next.toSorted((a, b) => at(a)[1] - at(b)[1] || at(a)[0] - at(b)[0]))
    hasChart = false
    hasApps = false
  }
  return made
}

/** What a template made, with ids of its own, to be added beside others made from the same one. */
export const withNewIds = (items: LayoutItem[]): LayoutItem[] =>
  // An icon is known by its app.
  items.map((item) => (item.type === 'app' ? item : { ...item, id: newId() }))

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

/** The pages of a Home nobody has arranged, from what the boat has now. The first shows even with nothing on it. */
export const startPages = (items: readonly Item[], apps: readonly App[] = [], chart?: App): LayoutPage[] =>
  TEMPLATES.filter(({ isThereAtFirst }) => isThereAtFirst).flatMap((template, at) => {
    const made = dashboardsFor(template, items, chart, apps)
    return (made.length || at ? made : [[]]).map((items, index) => ({
      // The first has no name, so it is headed by the boat's. One that takes what another doesn't hold is called by where
      // it is, as after any dashboard that is full.
      ...(index
        ? { id: `${template.id}-${index + 1}` }
        : at && { id: template.id, name: template.name, icon: template.icon }),
      spacing: NEW_SPACING,
      items
    }))
  })
