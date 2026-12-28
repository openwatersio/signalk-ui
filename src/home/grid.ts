import type { Size } from './model'
import type { Spacing } from './spacing'

// Rows are one height so a widget can span them, and later items fill the gaps a large one leaves.
const GRIDS = 'grid grid-flow-dense gap-0'
const CLOSE = `${GRIDS} auto-rows-[7.75rem] grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]`
// The space is each widget's own, half of it on every side. See AROUND_EACH in home/spacing.
export const GRID: Record<Spacing, string> = {
  none: `${CLOSE} -mx-(--page-x)`,
  tight: `${CLOSE} mx-[calc(0.25rem-var(--page-x))]`,
  // As much larger as the space, so a widget has as much room in it.
  loose: `${GRIDS} auto-rows-[8.25rem] grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] @2xl:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] mx-[calc(0.5rem-var(--page-x))]`
}

export const SPANS: Record<Size, string> = {
  '1x1': '',
  '2x1': 'col-span-2',
  '1x2': 'row-span-2',
  '2x2': 'col-span-2 row-span-2'
}
