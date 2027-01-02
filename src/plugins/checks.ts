import type { Check, StoreDetail, TestJob } from '@/server/types'

export type Result = 'passed' | 'warning' | 'failed' | 'unknown'

// The registry words its checks for plugin authors. Checks it adds later keep its wording.
const WORDS: Record<string, { title: string; ok?: string; warn?: string; fail?: string }> = {
  compatible: { title: 'Installs', ok: 'npm installed it without errors', fail: 'npm couldn’t install it' },
  loads: {
    title: 'Loads',
    ok: 'Signal K can load it',
    fail: 'Signal K couldn’t load it',
    warn: 'Not tried, because it didn’t install'
  },
  activates: {
    title: 'Starts',
    ok: 'It starts with its default settings',
    fail: 'It didn’t start with its default settings',
    warn: 'Not tried, because it didn’t load'
  },
  webapp: { title: 'App only', ok: 'Nothing runs on the server, so there is nothing to load or start' },
  tested: {
    title: 'Its own tests',
    ok: 'It has tests, and they pass',
    fail: 'It has tests, and they fail',
    warn: 'It has no tests of its own'
  },
  audit: { title: 'Security audit' },
  'has-providers': {
    title: 'Serves other plugins',
    ok: 'It offers something others can use, such as weather, charts or history'
  }
}

const RESULTS = { ok: 'passed', warn: 'warning', fail: 'failed' } as const

export function describeCheck(check: Check): { result: Result; title: string; line: string } {
  const words = WORDS[check.id]
  const title = words?.title ?? check.title
  // The registry sends an audit it couldn't run as a warning.
  if (check.unknown || (check.id === 'audit' && /unknown/i.test(check.subtitle)))
    return { result: 'unknown', title, line: 'Not known' }
  return { result: RESULTS[check.status] ?? 'unknown', title, line: words?.[check.status] ?? check.subtitle }
}

const PLATFORMS: Record<string, string> = {
  'linux-x64': 'Linux',
  'linux-arm64': 'Linux on ARM, such as a Raspberry Pi',
  'armv7-cerbo': 'Victron Cerbo',
  macos: 'macOS',
  windows: 'Windows',
  integration: 'Inside Signal K'
}

const OUTCOMES: Record<string, string> = {
  success: 'passed',
  failure: 'failed',
  skipped: 'skipped',
  cancelled: 'cancelled',
  in_progress: 'still running'
}

/** Whether the Checks page has anything to show: checks, the author's test results, or how much the plugin is used. */
export function hasChecks({ indicators, pluginCi }: Pick<StoreDetail, 'indicators' | 'pluginCi'> = {}) {
  const { stars, downloadsPerWeek, openIssues, contributors } = indicators?.rawMetrics ?? {}
  const hasNumbers = [stars, downloadsPerWeek, openIssues, contributors].some((n) => n != null)
  return !!indicators?.checks?.length || !!pluginCi || hasNumbers
}

/** Whether these come from the registry's tests. Without them the server judges the package by its description alone. */
export const isTested = (checks: Check[]) => checks.some((check) => check.id === 'compatible')

/** `passed`, `failed`, or why there is neither, in words. */
export type Outcome = string

/** The jobs of one test run, by the kind of computer they ran on, in the order of the list above. */
export function byPlatform(jobs: TestJob[] = []) {
  const order = Object.keys(PLATFORMS)
  const rank = (platform: string) => (order.includes(platform) ? order.indexOf(platform) : order.length)
  const found = new Map<string, { label: string; outcome: Outcome; url?: string }[]>()
  for (const job of [...jobs].sort((a, b) => rank(a.platform) - rank(b.platform) || a.node - b.node)) {
    const list = found.get(job.platform) ?? []
    list.push({
      label: `Node ${job.node}${job.server_version ? `, Signal K ${job.server_version}` : ''}`,
      // GitHub has more conclusions than the registry lists, such as `timed_out`.
      outcome: job.conclusion ? (OUTCOMES[job.conclusion] ?? String(job.conclusion).replaceAll('_', ' ')) : 'no result',
      url: job.job_url
    })
    found.set(job.platform, list)
  }
  return [...found].map(([platform, jobs]) => ({ name: PLATFORMS[platform] ?? platform, jobs }))
}
