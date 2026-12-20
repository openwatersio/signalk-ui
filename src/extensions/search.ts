import type { Extension } from './model'
import { CATEGORIES } from './starterSet'

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (s: string) =>
  plain(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
interface Indexed {
  extension: Extension
  name: string[]
  /** Joined so that "nodered" and "node red" find the same thing. */
  joined: string
  line: string[]
  other: string[]
  id: string
}

const index = (e: Extension): Indexed => {
  const name = words(e.name)
  const other = [e.id, e.about, e.author, ...e.keywords, e.category === undefined ? '' : CATEGORIES[e.category]!].join(
    ' '
  )
  return {
    extension: e,
    name,
    joined: name.join(''),
    line: words(e.line),
    other: words(other),
    id: words(e.id).join('')
  }
}

/** True when the words differ by one added, missing, wrong or swapped letter. */
function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  )
}

const startsWith = (list: string[], word: string) => list.some((t) => t.startsWith(word))
const isNear = (list: string[], word: string) =>
  word.length > 3 && list.some((t) => oneTypo(word, t) || oneTypo(word, t.slice(0, word.length)))

/** How well one word matches, best in the name. Zero means it doesn't. */
function matchWord(x: Indexed, word: string, typos: boolean): number {
  if (x.name.includes(word)) return 8
  if (startsWith(x.name, word)) return 6
  if (word.length > 2 && x.joined.includes(word)) return 5
  if (typos && isNear(x.name, word)) return 4
  if (startsWith(x.line, word)) return 3
  if (startsWith(x.other, word) || (word.length > 3 && x.id.includes(word))) return 1.5
  return typos && isNear(x.other, word) ? 1 : 0
}

/** Every word has to match, in any order. One wrong letter is forgiven when nothing matches exactly. */
export function createSearch(extensions: Extension[], rank = new Map<string, number>()) {
  const indexed = extensions.map(index)
  return (query: string): Extension[] => {
    const wanted = words(query)
    if (!wanted.length) return extensions
    const run = (typos: boolean) =>
      indexed
        .flatMap((x) => {
          const scores = wanted.map((word) => matchWord(x, word, typos))
          if (scores.includes(0)) return []
          const score = scores.reduce((a, b) => a + b) / wanted.length
          return [{ x, score: score + (rank.get(x.extension.id) ?? 0) + (x.extension.inStarterSet ? 1 : 0) }]
        })
        .sort((a, b) => b.score - a.score)
        .map(({ x }) => x.extension)
    const exact = run(false)
    return exact.length ? exact : run(true)
  }
}
