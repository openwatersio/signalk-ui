import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/** Takes the README's screenshots, on the same server and build the browser tests use. See scripts/screenshots.spec.ts. */
export default defineConfig({
  ...base,
  testDir: '.',
  projects: [
    { ...base.projects!.find((project) => project.name === 'sign in'), testDir: 'test/e2e' },
    { name: 'screenshots', testMatch: 'scripts/screenshots.spec.ts', dependencies: ['sign in'] }
  ]
})
