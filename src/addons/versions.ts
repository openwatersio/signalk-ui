/** What npm says about a package, as far as choosing a version needs. */
export interface Packument {
  versions?: Record<string, { deprecated?: string }>
  'dist-tags'?: Record<string, string>
}

export interface Versions {
  /** The last few releases, and any test versions newer than the newest of them. Newest first. */
  recent: string[]
  /** Every version the author hasn't withdrawn. Newest first. */
  all: string[]
  /** The one the author means people to use. */
  newest?: string
  /** The names the author gave a version, such as `beta`. */
  tags: Record<string, string[]>
}

const RECENT_RELEASES = 5

const parse = (version: string) => {
  const [core = '', ...rest] = version.split('+')[0]!.split('-')
  const pre = rest.join('-')
  return { numbers: core.split('.').map(Number), pre: pre ? pre.split('.') : [] }
}

const isTestVersion = (version: string) => parse(version).pre.length > 0

/** Orders versions the way semver does. Negative when `a` is the older. */
export function compareVersions(a: string, b: string) {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) {
    const difference = (x.numbers[i] || 0) - (y.numbers[i] || 0)
    if (difference) return difference
  }
  // A release is newer than its own test versions.
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    const [isNumberP, isNumberQ] = [/^\d+$/.test(p), /^\d+$/.test(q)]
    if (isNumberP && isNumberQ) return Number(p) - Number(q)
    if (isNumberP !== isNumberQ) return isNumberP ? -1 : 1
    return p < q ? -1 : 1
  }
  return 0
}

export function listVersions(packument: Packument): Versions {
  const all = Object.entries(packument.versions ?? {})
    .filter(([, { deprecated }]) => !deprecated)
    .map(([version]) => version)
    .sort((a, b) => compareVersions(b, a))
  const firstRelease = all.findIndex((v) => !isTestVersion(v))
  const releases = all.filter((v) => !isTestVersion(v)).slice(0, RECENT_RELEASES)
  const recent = firstRelease < 0 ? all : [...all.slice(0, firstRelease), ...releases]
  const tags: Versions['tags'] = {}
  // `latest` only says which is newest, which the order already shows.
  for (const [tag, version] of Object.entries(packument['dist-tags'] ?? {}))
    if (tag !== 'latest') (tags[version] ??= []).push(tag)
  return { recent, all, newest: packument['dist-tags']?.latest ?? releases[0], tags }
}
