const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (s = '') =>
  plain(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** What can be searched in one thing, from what counts most to what counts least. */
export interface SearchText {
  name: string
  line?: string
  other?: string
  id?: string
  /** Where it is, such as the page a setting is on. It helps narrow a search, but isn't enough to be found by. */
  context?: string
}

const CONTEXT_SCORE = 0.5

const index = ({ name, line, other, id, context }: SearchText) => ({
  name: words(name),
  /** Joined so that "nodered" and "node red" find the same thing. */
  joined: words(name).join(''),
  line: words(line),
  other: words(other),
  id: words(id).join(''),
  context: words(context)
})
type Indexed = ReturnType<typeof index>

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
  if (typos && isNear(x.other, word)) return 1
  return startsWith(x.context, word) ? CONTEXT_SCORE : 0
}

/**
 * Every word has to match, in any order. One wrong letter is forgiven when nothing matches exactly. The best matches come
 * first, and equal ones stay in the order given.
 */
export function createSearch<T>(items: T[], textOf: (item: T) => SearchText, boost: (item: T) => number = () => 0) {
  const indexed = items.map((item) => ({ item, text: index(textOf(item)) }))
  return (query: string): T[] => {
    const wanted = words(query)
    if (!wanted.length) return items
    const run = (typos: boolean) =>
      indexed
        .flatMap(({ item, text }) => {
          const scores = wanted.map((word) => matchWord(text, word, typos))
          if (scores.includes(0) || Math.max(...scores) <= CONTEXT_SCORE) return []
          return [{ item, score: scores.reduce((a, b) => a + b) / wanted.length + boost(item) }]
        })
        .sort((a, b) => b.score - a.score)
        .map(({ item }) => item)
    const exact = run(false)
    return exact.length ? exact : run(true)
  }
}
