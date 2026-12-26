import { createSearch as createTextSearch } from '@/lib/search'
import type { Plugin } from './model'
import { CATEGORIES } from './starterSet'

/** `within` is the category every one of them is in, whose name would otherwise match them all. */
export const createSearch = (plugins: Plugin[], rank = new Map<string, number>(), within?: number) =>
  createTextSearch(
    plugins,
    (e) => ({
      name: e.name,
      line: e.line,
      other: [e.id, e.about, e.author, ...e.keywords, e.category === within ? '' : CATEGORIES[e.category ?? -1]].join(
        ' '
      ),
      id: e.id
    }),
    (e) => (rank.get(e.id) ?? 0) + (e.inStarterSet ? 1 : 0)
  )
