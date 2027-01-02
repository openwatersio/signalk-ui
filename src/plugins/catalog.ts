import type { Plugin } from './model'

/** How many entries the widest layout shows in a short list. */
const SHORT_LIST = 12

/**
 * Weekly downloads, GitHub stars, and how many other plugins recommend it, weighted equally.
 * Each is on a log scale and measured against the highest, so one huge number can't decide it.
 * See docs/features/plugins.md.
 */
export function rankPlugins(plugins: Plugin[]): Map<string, number> {
  const recommendations = new Map<string, number>()
  for (const e of plugins) for (const id of e.recommends) recommendations.set(id, (recommendations.get(id) ?? 0) + 1)
  const signals = plugins.map((e) =>
    [e.downloads, e.stars, recommendations.get(e.id) ?? 0].map((n) => Math.log2(1 + n))
  )
  // What ships with the server is downloaded along with it, which would flatten everyone else.
  const highest = [0, 1, 2].map((i) =>
    Math.max(1, ...signals.filter((_, n) => !plugins[n]!.installed?.bundled).map((s) => s[i]!))
  )
  return new Map(
    plugins.map((e, n) => [e.id, signals[n]!.reduce((sum, s, i) => sum + Math.min(1, s / highest[i]!), 0)])
  )
}

export function browse(plugins: Plugin[]) {
  const rank = rankPlugins(plugins)
  const byRank = (a: Plugin, b: Plugin) => rank.get(b.id)! - rank.get(a.id)!
  const offered = plugins.filter((e) => !e.installed && !e.deprecated)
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
      plugins.filter((e) => e.category === category).sort((a, b) => +b.inStarterSet - +a.inStarterSet || byRank(a, b))
  }
}
