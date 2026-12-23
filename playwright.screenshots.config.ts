import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/** Takes the README's screenshots, on the same servers and build as the browser tests. See scripts/screenshots.spec.ts. */
export default defineConfig({
  ...base,
  testDir: '.',
  projects: [{ name: 'screenshots', testMatch: 'scripts/screenshots.spec.ts' }]
})
