import { createSearch as createTextSearch } from '@/lib/search'
import type { Addon } from './model'
import { CATEGORIES } from './starterSet'

export const createSearch = (addons: Addon[], rank = new Map<string, number>()) =>
  createTextSearch(
    addons,
    (e) => ({
      name: e.name,
      line: e.line,
      other: [e.id, e.about, e.author, ...e.keywords, e.category === undefined ? '' : CATEGORIES[e.category]!].join(
        ' '
      ),
      id: e.id
    }),
    (e) => (rank.get(e.id) ?? 0) + (e.inStarterSet ? 1 : 0)
  )
