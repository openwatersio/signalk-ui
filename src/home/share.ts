import type { Size } from './model'
import { drawnAt, leastOf, unitsOf, type Place } from './places'

/* How a template divides a dashboard among what it puts on it. */

/** How many times its own size a widget is made to fill the room it has, so one alone doesn't fill a screen. */
const MOST = 3

/** Cuts a length into whole cells by these shares, as even as they go. Each comes with where it starts. */
export function cut(from: number, length: number, shares: readonly number[]): [start: number, length: number][] {
  const all = shares.reduce((sum, share) => sum + share, 0)
  let before = 0
  const at = (share: number) => from + Math.round((length * share) / all)
  return shares.map((share) => {
    const start = at(before)
    before += share
    return [start, at(before) - start]
  })
}

/**
 * The places of this many widgets of one size that share a place evenly, by row and then from the left. Fewer when it
 * doesn't hold them all. `sizes` are those every one of them can be drawn at.
 *
 * Those beside each other are as wide as each other, even where that leaves a column empty. Where the rows don't come out
 * even the first are a cell taller, since what comes first matters most.
 */
export function share(count: number, size: Size, sizes: readonly Size[], place: Place): Place[] {
  const [column, row, width, height] = place
  const [across, down] = unitsOf(size)
  const [least, lowest] = leastOf(sizes)
  const [mostColumns, mostRows] = [Math.floor(width / least), Math.floor(height / lowest)]
  const held = Math.min(count, mostColumns * mostRows)
  let best: { columns: number; rows: number; score: number } | undefined
  for (let columns = 1; columns <= Math.min(held, mostColumns); columns++) {
    const rows = Math.ceil(held / columns)
    if (rows > mostRows) continue
    const [w, h] = [Math.floor(width / columns), height / rows]
    // The largest widgets win, unless they are drawn at another size for it or leave much of the room empty.
    const isItself = drawnAt([0, 0, w, Math.round(h)], sizes) === size
    const empty = 1 - (held * w) / (rows * width)
    const score = Math.min(w / across, h / down, MOST) - (isItself ? 0 : 0.1) - empty / 2
    if (!best || score > best.score) best = { columns, rows, score }
  }
  if (!best) return []
  const { columns, rows } = best
  const w = Math.min(Math.floor(width / columns), across * MOST)
  const tall = Math.min(height, rows * down * MOST)
  const [h, taller] = [Math.floor(tall / rows), tall % rows]
  return Array.from({ length: held }, (_, index): Place => {
    const line = Math.floor(index / columns)
    return [column + (index % columns) * w, row + line * h + Math.min(line, taller), w, h + (line < taller ? 1 : 0)]
  })
}
