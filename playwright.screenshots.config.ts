import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/** Takes the pictures in the README and docs/features, on the same servers and build as the browser tests. See scripts/screenshots.spec.ts. */
export default defineConfig({
  ...base,
  reporter: 'list',
  testDir: '.',
  projects: [{ name: 'screenshots', testMatch: 'scripts/screenshots.spec.ts' }]
})
