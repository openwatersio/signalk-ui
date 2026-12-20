import data from './data/catalog.json'

export type Extension = {
  id: string; name: string; line: string; cat?: number; picked: boolean; icon?: string; bundled?: boolean; rank: number
  updated: string; version: string; by: string; about: string; keywords: string; shots?: string[]; url: string; starts?: boolean
}
export const CATEGORIES = data.categories
export const ALL = (data.catalog as Extension[]).toSorted((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
const byRank = (a: Extension, b: Extension) => b.rank - a.rank

export const INSTALLED = ALL.filter(e => e.bundled)
export const POPULAR = ALL.filter(e => !e.bundled).sort(byRank).slice(0, 12)
export const RECENT = ALL
  .filter(e => !e.bundled && e.picked && e.icon && e.starts && !POPULAR.includes(e) && !/beta|experimental/i.test(e.name + e.line))
  .sort((a, b) => b.updated.localeCompare(a.updated) || byRank(a, b)).slice(0, 12)
export const inCategory = (cat: number) => ALL.filter(e => e.cat === cat).sort((a, b) => +b.picked - +a.picked || byRank(a, b))

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const INDEX = ALL.map(e => {
  const name = words(e.name)
  const other = words([e.id, e.line, e.about, e.keywords, e.by, e.cat === undefined ? '' : CATEGORIES[e.cat]].join(' '))
  // Joined so that "nodered" and "node red" find the same thing.
  return { e, name, joined: name.join(''), line: words(e.line), other, otherJoined: words(e.id).join('') }
})

/** True when the words differ by one added, missing, wrong or swapped letter. */
function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}

export function search(query: string) {
  const wanted = words(query)
  if (!wanted.length) return []
  const run = (typos: boolean) => INDEX.flatMap(x => {
    let score = 0
    for (const w of wanted) {
      const starts = (list: string[]) => list.some(t => t.startsWith(w))
      const near = (list: string[]) => typos && w.length > 3 && list.some(t => oneTypo(w, t) || oneTypo(w, t.slice(0, w.length)))
      const s = x.name.includes(w) ? 8 : starts(x.name) ? 6 : x.joined.includes(w) && w.length > 2 ? 5 : near(x.name) ? 4
        : starts(x.line) ? 3 : starts(x.other) || (w.length > 3 && x.otherJoined.includes(w)) ? 1.5 : near(x.other) ? 1 : 0
      if (!s) return []
      score += s
    }
    return [{ e: x.e, score: score / wanted.length + x.e.rank + (x.e.picked ? 1 : 0) }]
  }).sort((a, b) => b.score - a.score).map(x => x.e)
  const exact = run(false)
  return exact.length ? exact : run(true)
}
