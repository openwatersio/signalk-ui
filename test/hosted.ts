/**
 * Whether these are one of GitHub's own machines, in CI. A published plugin is someone else's code, and it is installed
 * and run nowhere else: not on a computer of ours, and not on a runner of our own.
 */
export function isOnGithubsRunner(env: Record<string, string | undefined> = process.env) {
  if (env.GITHUB_ACTIONS !== 'true') return false
  // Skipping here would pass CI without the tests that only CI runs.
  if (!env.RUNNER_ENVIRONMENT) throw new Error('GitHub Actions didn’t say whose runner this is.')
  return env.RUNNER_ENVIRONMENT === 'github-hosted'
}

export const IS_ON_GITHUBS_RUNNER = isOnGithubsRunner()

/** Why a test that installs a published plugin is skipped. */
export const ONLY_ON_GITHUBS_RUNNER =
  'Installs and runs a published plugin, which is someone else’s code. That happens only in CI on a GitHub-hosted runner.'
