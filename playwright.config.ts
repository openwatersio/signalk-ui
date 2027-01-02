import { defineConfig, devices } from '@playwright/test'

// Node otherwise lets each test process and Signal K server grow to gigabytes. It takes the last of two values, so yours wins.
process.env.NODE_OPTIONS = `--max-old-space-size=256 --max-semi-space-size=4 ${process.env.NODE_OPTIONS ?? ''}`.trim()

/**
 * Tests the built UI against Signal K servers of its own, so it can install, restart and uninstall without touching yours.
 * Each worker starts one. See test/server.ts.
 * Installing a published plugin happens only in CI on a GitHub-hosted runner. See test/hosted.ts.
 */
export default defineConfig({
  testDir: 'test/e2e',
  globalSetup: './test/setup.ts',
  // Each worker runs a Signal K server and a browser, which together keep more than one core busy.
  workers: 3,
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  // Well below CI's limit for the job, so a run that is too slow still says so and leaves its logs.
  globalTimeout: process.env.CI ? 22 * 60_000 : 0,
  // The second writes how long each test took and what it used to test-logs/browser.
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ['./scripts/test-logs/playwright.mjs', { summary: process.env.GITHUB_STEP_SUMMARY }]
  ],
  use: {
    actionTimeout: 15_000,
    // Otherwise nothing sounds until a test touches the page.
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    // Without a film of the page, which slows every test. A trace still has the page around each action.
    trace: { mode: 'retain-on-failure', screenshots: false },
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1180, height: 820 } }
    },
    {
      name: 'phone',
      testMatch: ['layout.spec.ts', 'window.spec.ts'],
      use: { ...devices['Pixel 7'] }
    }
  ]
})
