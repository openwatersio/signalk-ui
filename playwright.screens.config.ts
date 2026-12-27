import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

const { defaultBrowserType: _, ...pixel } = devices['Pixel 7']

/** Takes pictures of any screens at three widths, on the same servers and build as the browser tests. See scripts/screens.mjs. */
export default defineConfig({
  ...base,
  reporter: 'list',
  testDir: 'scripts',
  testMatch: 'screens.spec.ts',
  // Playwright empties this folder first, so it isn't the one that holds the browser tests' results.
  outputDir: 'test-results/screens',
  globalTeardown: './scripts/sheet.ts',
  use: { ...base.use, screenshot: 'off', trace: 'off', colorScheme: 'light' },
  projects: [
    { name: 'phone', use: { ...pixel, viewport: { width: 390, height: 760 } } },
    { name: 'tablet', use: { viewport: { width: 1100, height: 760 } } },
    { name: 'wide', use: { viewport: { width: 1680, height: 1000 } } }
  ]
})
