import { defineConfig, devices } from '@playwright/test'

/**
 * Tests the built UI against Signal K servers of its own, so it can install, restart and uninstall without touching yours.
 * Each worker starts one. See test/server.ts.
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
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    actionTimeout: 15_000,
    // Otherwise every page says that sound is off until it is touched, which moves what is under it.
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    trace: 'retain-on-failure',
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
