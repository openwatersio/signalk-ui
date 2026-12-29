import { typeOf } from '@/widgets/catalog'
import { sizeOf } from '@/widgets/slots'
import { newPage } from './layout'
import type { App, LayoutItem, LayoutPage, Size, WidgetItem } from './model'
import {
  cellsOf,
  COLUMNS,
  drawnAt,
  leastOf,
  minsOf,
  placesOf,
  readingOrder,
  readPlace,
  resize,
  ROWS,
  rowsOf,
  spaceFor,
  unitsOf,
  type Place,
  type Places,
  type Thing
} from './places'
import { spacingOf } from './spacing'

/* What is on a dashboard and where, on a screen that shows it as it was arranged. */

/** The least an icon starts at. */
const ICON_MIN = [3, 3] as const
/** An app needs this much to be used. */
const FRAME_MIN = [6, 5] as const

export const sizesOf = (item: WidgetItem): readonly Size[] => typeOf(item.widget)?.sizes ?? ['1x1', '2x1', '1x2', '2x2']

/**
 * One item as something to place, or nothing for what doesn't show: a kind this version doesn't know, or the icon of an
 * app that is gone. Such a one keeps the place it was saved with, for when it is back.
 */
function thingOf(item: LayoutItem, apps: readonly App[]): Thing | undefined {
  const { id } = item
  const place = readPlace(item.place)
  if (item.type === 'widget')
    return { id, place, min: leastOf(sizesOf(item)), units: unitsOf(sizeOf(item, typeOf(item.widget))) }
  if (item.type === 'frame')
    return typeof item.app === 'string' ? { id, place, min: FRAME_MIN, units: [2, 2], isFrame: true } : undefined
  if (item.type === 'app' && apps.some((app) => app.id === id))
    return { id, place, min: ICON_MIN, units: [1, 1], isFixed: true }
  return undefined
}

const thingsOn = (page: LayoutPage | undefined, apps: readonly App[]) =>
  (page?.items ?? []).flatMap((item) => thingOf(item, apps) ?? [])

/** Where everything that shows on a dashboard is, and the smallest each can be. */
export function arrangementOf(page: LayoutPage | undefined, apps: readonly App[]) {
  const things = thingsOn(page, apps)
  const places = placesOf(things)
  return { places, mins: minsOf(things, places) }
}

const isSame = (a: Place | undefined, b: Place) => !!a && a.every((each, index) => each === b[index])

/**
 * A dashboard with everything in these places. A phone shows it in the order it is read in, until someone changes that
 * order there. A widget that is now drawn at another size has that size on a phone too.
 */
function put(page: LayoutPage, before: Places, places: Places, wasInOrder: boolean): LayoutPage {
  const items = page.items.map((item) => {
    const place = places.get(item.id)
    if (!place) return item
    const was = before.get(item.id)
    const next = isSame(readPlace(item.place), place) ? item : { ...item, place: [...place] }
    if (next.type !== 'widget' || !was) return next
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

/** Whether the list is in the order the dashboard is read in. What was never placed is, since it was placed by the list. */
function isInOrder(items: readonly LayoutItem[], places: Places) {
  const listed = items.filter(({ id }) => places.has(id))
  if (listed.every((item) => !readPlace(item.place))) return true
  return readingOrder(places).every((id, index) => listed[index]?.id === id)
}

export const setPlaces = (pages: LayoutPage[], on: number, places: Places, apps: readonly App[]): LayoutPage[] =>
  pages.map((page, index) => {
    if (index !== on) return page
    const before = arrangementOf(page, apps).places
    return put(page, before, places, isInOrder(page.items, before))
  })

/** What something new would take, without its own say: an icon is as large as the others there. */
function wantOf(
  thing: Thing,
  item: LayoutItem,
  there: Places,
  items: readonly LayoutItem[],
  carried?: Place
): [number, number] {
  // Carried from another dashboard, it is as large as it was.
  if (carried) return [carried[2], carried[3]]
  if (thing.isFrame) return [COLUMNS, ROWS]
  const other = item.type === 'app' && items.find(({ type, id }) => type === 'app' && there.has(id))
  const like = other && there.get(other.id)
  return like ? [like[2], like[3]] : cellsOf(`${thing.units[0]}x${thing.units[1]}` as Size)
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
  apps: readonly App[]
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
    const before = arrangementOf(old, apps).places
    const was = new Map(old.items.map((item) => [item.id, item]))
    const things = thingsOn(page, apps)
    const mins = minsOf(things, before)
    let places: Places = new Map(things.flatMap(({ id }) => (before.has(id) ? [[id, before.get(id)!] as const] : [])))
    const isLong = rowsOf(before) > ROWS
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
        let isResized = false
        for (const unit of [4, 3]) {
          const [width, height] = cellsOf(size, unit)
          const column = Math.min(place[0], COLUMNS - width)
          const row = Math.min(place[1], Math.max(0, rowsOf(places) - height))
          const resized = resize(places, thing.id, [column, row, width, height], mins)
          if (resized && rowsOf(resized) <= rowsOf(places)) {
            places = resized
            isResized = true
            break
          }
        }
        if (!isResized) {
          kept.set(thing.id, { ...item, size: earlier.size })
          cramped = made.length
        }
        continue
      }
      const from = pages.findIndex(
        ({ items }, other) => other !== index && isIn(items, thing.id) && !isIn(next[other]?.items ?? [], thing.id)
      )
      const carried = from < 0 ? undefined : arrangementOf(pages[from], apps).places.get(thing.id)
      const want = wantOf(thing, item, places, page.items, carried)
      const [gone] = left.length === 1 && things.length === before.size ? left : []
      const vacated = gone && before.get(gone.id)
      if (vacated && !thing.isFrame) {
        add([vacated[0], vacated[1], Math.min(want[0], vacated[2]), Math.min(want[1], vacated[3])])
        continue
      }
      const space = spaceFor(places, want, thing.min)
      if (space) add(space)
      else if (vacated) {
        // An icon that becomes a pane on a full dashboard: the others make way for the least it needs.
        const [width, height] = thing.min
        const at: Place = [
          Math.min(vacated[0], COLUMNS - width),
          Math.min(vacated[1], rowsOf(places) - height),
          width,
          height
        ]
        const settled = resize(new Map(places).set(thing.id, vacated), thing.id, at, minsOf(things, places))
        if (settled) places = settled
        else homeless.push(item)
      } else if (isLong) {
        const [width, height] = thing.isFrame ? [COLUMNS, 8] : want
        add([0, rowsOf(places), width, height])
      } else homeless.push(item)
    }
    const items = page.items.flatMap((item) => (homeless.includes(item) ? [] : kept.get(item.id)!))
    made.push(put({ ...page, items }, before, places, isInOrder(old.items, before)))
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
    const { places } = arrangementOf(old, apps)
    return put(page, places, places, false)
  })

const isIn = (items: readonly LayoutItem[], id: string) => items.some((item) => item.id === id)
