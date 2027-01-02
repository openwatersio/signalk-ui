import { expect, it } from 'vitest'
import { isOnGithubsRunner } from './hosted.ts'

it('is one of GitHub’s runners only when GitHub Actions says so', () => {
  expect(isOnGithubsRunner({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' })).toBe(true)
  expect(isOnGithubsRunner({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' })).toBe(false)
  expect(isOnGithubsRunner({})).toBe(false)
  // Any other CI, and a value someone left in their shell.
  expect(isOnGithubsRunner({ CI: '1' })).toBe(false)
  expect(isOnGithubsRunner({ RUNNER_ENVIRONMENT: 'github-hosted' })).toBe(false)
})

it('stops where GitHub Actions doesn’t say whose runner it is, which would skip what only CI tests', () => {
  expect(() => isOnGithubsRunner({ GITHUB_ACTIONS: 'true' })).toThrow('whose runner')
})
