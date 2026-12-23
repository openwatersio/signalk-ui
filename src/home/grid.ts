import type { Size } from './model'

// Rows are one height so a widget can span them, and later items fill the gaps a large one leaves.
export const GRID =
  'grid grid-flow-dense auto-rows-[7.75rem] grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-4 pt-2 @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] @2xl:gap-y-6'

export const SPANS: Record<Size, string> = {
  '1x1': '',
  '2x1': 'col-span-2',
  '1x2': 'row-span-2',
  '2x2': 'col-span-2 row-span-2'
}
