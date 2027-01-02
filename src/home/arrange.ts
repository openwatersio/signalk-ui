import { typeOf } from '@/widgets/catalog'
import { sizeOf } from '@/widgets/slots'
import { newPage } from './layout'
import type { App, LayoutItem, LayoutPage, Size, WidgetItem } from './model'
import { fromOlder, olderPlaceOf, placeIn, turned, withPlace } from './grids'
import {
  drawnAt,
  leastOf,
  minsOf,
  overlaps,
  placesOf,
  readingOrder,
  FRAME_MIN,
  resize,
  rowsOf,
  spaceFor,
  unitsOf,
  WIDE,
  type Grid,
  type Place,
  type Places,
  type Thing
} from './places'
import { spacingOf } from './spacing'

/* What is on a dashboard and where, on a screen that shows it as it was arranged. */

export const sizesOf = (item: WidgetItem): readonly Size[] => typeOf(item.widget)?.sizes ?? ['1x1', '2x1', '1x2', '2x2']

/**
 * One item as something to place, or nothing for what doesn't show: a kind this version doesn't know, or the icon of an
 * app that is gone. Such a one keeps the place it was saved with, for when it is back.
 */
function thingOf(item: LayoutItem, apps: readonly App[], grid: Grid): Thing | undefined {
  const { id } = item
  const place = placeIn(item, grid)
  if (item.type === 'widget')
    return { id, place, min: leastOf(sizesOf(item)), units: unitsOf(sizeOf(item, typeOf(item.widget))) }
  if (item.type === 'frame')
    return typeof item.app === 'string' ? { id, place, min: FRAME_MIN, units: [2, 2], isFrame: true } : undefined
  if (item.type === 'app' && apps.some((app) => app.id === id))
    return { id, place, min: [1, 1], units: [1, 1], isFixed: true }
  return undefined
}

const thingsOn = (page: LayoutPage | undefined, apps: readonly App[], grid: Grid) =>
  (page?.items ?? []).flatMap((item) => thingOf(item, apps, grid) ?? [])

interface Arranged {
  places: Places
  mins: ReadonlyMap<string, readonly [number, number]>
  /** The icons, which have no edge of their own. */
  icons: ReadonlySet<string>
}

/** Where everything that shows on a dashboard is, and the smallest each can be. */
export function arrangementOf(page: LayoutPage | undefined, apps: readonly App[], grid: Grid): Arranged {
  const things = thingsOn(page, apps, grid)
  const places = followed(things, page, apps, grid) ?? placesOf(things, grid)
  const icons = new Set(page?.items.flatMap(({ id, type }) => (type === 'app' ? [id] : [])))
  return { places, mins: minsOf(things, places), icons }
}

/**
 * Places from the arrangement a grid follows. An upright screen with none of its own follows the wide one. On a wide one
 * a `place` is newer than any `places`, since saving those takes it away and only an older version writes it again.
 * Nothing when there is nothing to follow.
 */
function followed(
  things: readonly Thing[],
  page: LayoutPage | undefined,
  apps: readonly App[],
  grid: Grid
): Places | undefined {
  if (!page) return undefined
  if (grid.id !== WIDE.id) {
    if (things.some(({ place }) => place) || !isPlaced(page)) return undefined
    const { places } = arrangementOf(page, apps, WIDE)
    return turned(things.map((thing) => ({ ...thing, place: places.get(thing.id)! })))
  }
  const older = new Map(page.items.map((item) => [item.id, olderPlaceOf(item)]))
  const moved = things.flatMap((thing) => {
    const place = older.get(thing.id)
    return place ? [{ ...thing, place }] : []
  })
  if (!moved.length) return undefined
  const converted = fromOlder(moved)
  // Something that didn't show while the rest was arranged comes back where it was, if that is still empty.
  const current = things.flatMap(({ id, place }) => (place && !converted.has(id) ? [place] : []))
  return placesOf(
    things.map((thing) => {
      const place = converted.get(thing.id)
      if (!place) return thing
      return { ...thing, place: current.some((each) => overlaps(each, place)) ? undefined : place }
    }),
    grid
  )
}

/** Whether a dashboard was arranged on a wide screen, by this version or an older one. */
const isPlaced = ({ items }: LayoutPage) => items.some((item) => placeIn(item, WIDE) ?? olderPlaceOf(item))

const isSame = (a: Place | undefined, b: Place) => !!a && a.every((each, index) => each === b[index])

/**
 * A dashboard with everything in these places. A phone follows the wide arrangement: it shows things in the order that is
 * read in, until someone changes the order there, and a widget now drawn at another size has that size there too. An
 * upright one leaves the list alone, since a wide screen that was never arranged is laid out by it.
 */
function put(page: LayoutPage, before: Places, places: Places, wasInOrder: boolean, grid: Grid): LayoutPage {
  const items = page.items.map((item) => {
    const place = places.get(item.id)
    if (!place) return item
    const was = before.get(item.id)
    // One with an older `place` too is saved again even where it is, to take that away.
    const isSaved = isSame(placeIn(item, grid), place) && !(grid.id === WIDE.id && item.place)
    const next = isSaved ? item : withPlace(item, grid, place)
    if (next.type !== 'widget' || !was || grid.id !== WIDE.id) return next
    const size = drawnAt(place, sizesOf(next))
    return size === drawnAt(was, sizesOf(next)) ? next : { ...next, size }
  })
  if (!wasInOrder) return { ...page, items }
  const order = readingOrder(places)
  const placed = new Map(items.map((item) => [item.id, item]))
  let index = 0
  // What doesn't show stays where it is in the list.
  return { ...page, items: items.map((item) => (places.has(item.id) ? placed.get(order[index++]!)! : item)) }
}

/** Whether the list is to follow the arrangement, as it does until someone puts it in another order on a phone. */
function isInOrder(page: LayoutPage, apps: readonly App[], grid: Grid) {
  if (grid.id !== WIDE.id) return false
  // What was never placed was placed by the list.
  if (!isPlaced(page)) return true
  const { places } = arrangementOf(page, apps, WIDE)
  const listed = page.items.filter(({ id }) => places.has(id))
  return readingOrder(places).every((id, index) => listed[index]?.id === id)
}

export const setPlaces = (
  pages: LayoutPage[],
  on: number,
  places: Places,
  apps: readonly App[],
  grid: Grid
): LayoutPage[] =>
  pages.map((page, index) => {
    if (index !== on) return page
    const before = arrangementOf(page, apps, grid).places
    return put(page, before, places, isInOrder(page, apps, grid), grid)
  })

/** What something new would take, without its own say: an icon is as large as the others there. */
function wantOf(
  thing: Thing,
  item: LayoutItem,
  there: Places,
  items: readonly LayoutItem[],
  grid: Grid,
  carried?: Place
): [number, number] {
  // Carried from another dashboard, it is as large as it was.
  if (carried) return [carried[2], carried[3]]
  if (thing.isFrame) return [grid.columns, grid.rows]
  const other = item.type === 'app' && items.find(({ type, id }) => type === 'app' && there.has(id))
  const like = other && there.get(other.id)
  return like ? [like[2], like[3]] : [...thing.units]
}

/**
 * `next` with a place for whatever it has that `pages` doesn't, and everything else where it was. An icon that takes the
 * place of its app goes where that was. The rest goes in the largest space there is. What finds none goes on a new
 * dashboard after the full one, which `overflow` says the place of. A widget with no room for a size chosen for it keeps
 * the one it had, and `cramped` is the dashboard it is on.
 */
export function keepPlaces(
  pages: LayoutPage[],
  next: LayoutPage[],
  apps: readonly App[],
  grid: Grid
): { pages: LayoutPage[]; overflow?: number; cramped?: number } {
  const made: LayoutPage[] = []
  let overflow: number | undefined
  let cramped: number | undefined
  for (const [index, page] of next.entries()) {
    const old = pages[index]
    if (!old || old.items === page.items) {
      made.push(page)
      continue
    }
    const before = arrangementOf(old, apps, grid).places
    const was = new Map(old.items.map((item) => [item.id, item]))
    const things = thingsOn(page, apps, grid)
    const mins = minsOf(things, before)
    let places: Places = new Map(things.flatMap(({ id }) => (before.has(id) ? [[id, before.get(id)!] as const] : [])))
    const isLong = rowsOf(before, grid) > grid.rows
    const left = old.items.filter((item) => before.has(item.id) && !isIn(page.items, item.id))
    const homeless: LayoutItem[] = []
    const kept = new Map(page.items.map((item) => [item.id, item]))
    for (const thing of things) {
      const item = page.items.find(({ id }) => id === thing.id)!
      const place = before.get(thing.id)
      const add = (at: Place) => (places = new Map(places).set(thing.id, at))
      if (place) {
        const earlier = was.get(thing.id)
        if (item === earlier || item.type !== 'widget' || earlier?.type !== 'widget') continue
        const size = sizeOf(item, typeOf(item.widget))
        // The settings hold the size it is drawn at here. Another one was chosen by its name.
        if (size === drawnAt(place, sizesOf(item))) {
          kept.set(thing.id, { ...item, size: earlier.size })
          continue
        }
        const [width, height] = unitsOf(size)
        const column = Math.min(place[0], grid.columns - width)
        const row = Math.min(place[1], Math.max(0, rowsOf(places, grid) - height))
        const resized = resize(places, thing.id, [column, row, width, height], mins, grid)
        if (resized && rowsOf(resized, grid) <= rowsOf(places, grid)) places = resized
        else {
          kept.set(thing.id, { ...item, size: earlier.size })
          cramped = made.length
        }
        continue
      }
      const from = pages.findIndex(
        ({ items }, other) => other !== index && isIn(items, thing.id) && !isIn(next[other]?.items ?? [], thing.id)
      )
      const carried = from < 0 ? undefined : arrangementOf(pages[from], apps, grid).places.get(thing.id)
      const want = wantOf(thing, item, places, page.items, grid, carried)
      const [gone] = left.length === 1 && things.length === before.size ? left : []
      const vacated = gone && before.get(gone.id)
      if (vacated && !thing.isFrame) {
        add([vacated[0], vacated[1], Math.min(want[0], vacated[2]), Math.min(want[1], vacated[3])])
        continue
      }
      const space = spaceFor(places, want, thing.min, grid)
      if (space) add(space)
      else if (vacated) {
        // An icon that becomes a pane on a full dashboard: the others make way for the least it needs.
        const [width, height] = thing.min
        const at: Place = [
          Math.min(vacated[0], grid.columns - width),
          Math.min(vacated[1], rowsOf(places, grid) - height),
          width,
          height
        ]
        const settled = resize(new Map(places).set(thing.id, vacated), thing.id, at, minsOf(things, places), grid)
        if (settled) places = settled
        else homeless.push(item)
      } else if (isLong) {
        const [width, height] = thing.isFrame ? [grid.columns, Math.floor(grid.rows / 2)] : want
        add([0, rowsOf(places, grid), width, height])
      } else homeless.push(item)
    }
    const items = page.items.flatMap((item) => (homeless.includes(item) ? [] : kept.get(item.id)!))
    const changed = { ...page, items }
    // An upright screen without places of its own goes on without them through a removal, which takes nothing's place.
    const isFollowing = grid.id !== WIDE.id && !old.items.some((item) => placeIn(item, grid))
    const isKept = [...places].every(([id, place]) => isSame(before.get(id), place))
    made.push(
      isKept && (isFollowing || places.size === before.size)
        ? changed
        : put(changed, before, places, isInOrder(old, apps, grid), grid)
    )
    if (homeless.length) {
      const added = newPage(next, { items: homeless, spacing: spacingOf(page) })
      overflow = made.length
      made.push(added)
    }
  }
  return { pages: made, overflow, cramped }
}

/**
 * `next` with the places things had on a dashboard whose list was only put in another order, as on a phone. A dashboard
 * without places is laid out by its list, so another order would move everything on larger screens.
 */
export const keepOrder = (pages: LayoutPage[], next: LayoutPage[], apps: readonly App[]): LayoutPage[] =>
  next.map((page, index) => {
    const old = pages[index]
    if (!old || old.items === page.items || old.items.length !== page.items.length) return page
    if (!page.items.every((item) => old.items.includes(item))) return page
    const { places } = arrangementOf(old, apps, WIDE)
    return put(page, places, places, false, WIDE)
  })

const isIn = (items: readonly LayoutItem[], id: string) => items.some((item) => item.id === id)
