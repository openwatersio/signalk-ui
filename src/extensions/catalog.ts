import type { Extension } from './model'

/** How many entries the widest layout shows in a short list. */
const SHORT_LIST = 12

/**
 * Weekly downloads, GitHub stars, and how many other extensions recommend it, weighted equally.
 * Each is on a log scale and measured against the highest, so one huge number can't decide it.
 * See docs/browsing.md.
 */
export function rankExtensions(extensions: Extension[]): Map<string, number> {
  const recommendations = new Map<string, number>()
  for (const e of extensions) for (const id of e.recommends) recommendations.set(id, (recommendations.get(id) ?? 0) + 1)
  const signals = extensions.map((e) =>
    [e.downloads, e.stars, recommendations.get(e.id) ?? 0].map((n) => Math.log2(1 + n))
  )
  // What ships with the server is downloaded along with it, which would flatten everyone else.
  const highest = [0, 1, 2].map((i) =>
    Math.max(1, ...signals.filter((_, n) => !extensions[n]!.installed?.bundled).map((s) => s[i]!))
  )
  return new Map(
    extensions.map((e, n) => [e.id, signals[n]!.reduce((sum, s, i) => sum + Math.min(1, s / highest[i]!), 0)])
  )
}

export function browse(extensions: Extension[]) {
  const rank = rankExtensions(extensions)
  const byRank = (a: Extension, b: Extension) => rank.get(b.id)! - rank.get(a.id)!
  const offered = extensions.filter((e) => !e.installed && !e.deprecated)
  const popular = offered.toSorted(byRank).slice(0, SHORT_LIST)
  return {
    rank,
    popular,
    recent: offered
      .filter(
        (e) =>
          e.inStarterSet && e.icon && e.starts && !popular.includes(e) && !/beta|experimental/i.test(e.name + e.line)
      )
      .sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))
      .slice(0, SHORT_LIST),
    inCategory: (category: number) =>
      extensions
        .filter((e) => e.category === category)
        .sort((a, b) => +b.inStarterSet - +a.inStarterSet || byRank(a, b))
  }
}
