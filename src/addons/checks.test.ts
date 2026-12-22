import { expect, it } from 'vitest'
import { byPlatform, describeCheck, hasChecks, isTested } from './checks'

it('says what a registry check found in plain words', () => {
  const check = { id: 'activates', status: 'fail', title: 'Activates', subtitle: 'start() did not complete' } as const
  expect(describeCheck(check)).toEqual({
    result: 'failed',
    title: 'Starts',
    line: 'It didn’t start with its default settings'
  })
})

it("keeps the server's wording for a check it has no words for", () => {
  const check = {
    id: 'plotter-extension',
    status: 'ok',
    title: 'Registers providers',
    subtitle: 'One or more'
  } as const
  expect(describeCheck(check)).toEqual({ result: 'passed', title: 'Registers providers', line: 'One or more' })
  expect(describeCheck({ ...check, id: 'audit', status: 'warn', subtitle: 'High severity' })).toEqual({
    result: 'warning',
    title: 'Security audit',
    line: 'High severity'
  })
})

it("doesn't call a check with nothing to judge by a warning", () => {
  const check = { id: 'open-issues', status: 'warn', title: 'Open issues', subtitle: 'Unable', unknown: true } as const
  expect(describeCheck(check)).toEqual({ result: 'unknown', title: 'Open issues', line: 'Not known' })
})

it("doesn't call an audit that never ran a warning", () => {
  const audit = { id: 'audit', status: 'warn', title: 'Security audit', subtitle: 'Audit status unknown' } as const
  expect(describeCheck(audit).result).toBe('unknown')
})

it("tells the registry's tests from the server's own reading of a package", () => {
  const check = (id: string) => ({ id, status: 'ok', title: '', subtitle: '' }) as const
  expect(isTested([check('compatible'), check('audit')])).toBe(true)
  expect(isTested([check('documentation'), check('visual-assets')])).toBe(false)
})

it('names a result the registry has no word for, and copes with a run that lists no jobs', () => {
  const job = { platform: 'macos', node: 24, conclusion: 'timed_out' as never }
  expect(byPlatform([job])[0]!.jobs[0]!.outcome).toBe('timed out')
  expect(byPlatform(undefined)).toEqual([])
})

it('has something to show when there are only numbers, but not for a date alone', () => {
  expect(hasChecks({ indicators: { rawMetrics: { stars: 0 } } })).toBe(true)
  expect(hasChecks({ indicators: { checks: [], rawMetrics: { lastReleaseDate: '2026-01-02' } as object } })).toBe(false)
  expect(hasChecks({ pluginCi: { status: 'no-run' } })).toBe(true)
  expect(hasChecks(undefined)).toBe(false)
})

it('groups test jobs by the computer they ran on', () => {
  const job = (platform: string, node: number, conclusion: 'success' | 'failure' | null, more = {}) => ({
    platform,
    node,
    conclusion,
    ...more
  })
  expect(
    byPlatform([
      job('integration', 24, 'success', { server_version: 'latest' }),
      job('freebsd', 24, null),
      job('linux-x64', 26, 'failure', { job_url: 'https://example.com/1' }),
      job('linux-x64', 24, 'success')
    ])
  ).toEqual([
    {
      name: 'Linux',
      jobs: [
        { label: 'Node 24', outcome: 'passed', url: undefined },
        { label: 'Node 26', outcome: 'failed', url: 'https://example.com/1' }
      ]
    },
    { name: 'Inside Signal K', jobs: [{ label: 'Node 24, Signal K latest', outcome: 'passed', url: undefined }] },
    { name: 'freebsd', jobs: [{ label: 'Node 24', outcome: 'no result', url: undefined }] }
  ])
})
