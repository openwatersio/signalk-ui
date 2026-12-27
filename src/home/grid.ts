import type { Size } from './model'
import type { Spacing } from './spacing'

// Rows are one height so a widget can span them, and later items fill the gaps a large one leaves.
const COLUMNS =
  'grid grid-flow-dense auto-rows-[7.75rem] grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]'
// A widget has 4 px of its own around it, except with no spacing.
export const GRID: Record<Spacing, string> = {
  none: `${COLUMNS} gap-0 -mx-(--page-x)`,
  tight: `${COLUMNS} gap-0 mx-[calc(0.25rem-var(--page-x))]`,
  loose: `${COLUMNS} gap-x-2 gap-y-4 pt-2 @2xl:gap-y-6`
}

export const SPANS: Record<Size, string> = {
  '1x1': '',
  '2x1': 'col-span-2',
  '1x2': 'row-span-2',
  '2x2': 'col-span-2 row-span-2'
}
