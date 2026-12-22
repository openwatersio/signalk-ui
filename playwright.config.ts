import { defineConfig, devices } from '@playwright/test'
import { NMEA0183_PORT, SERVER_PORT, SERVER_URL, TCP_STREAM_PORT, UI_PORT } from './test/ports'

/** Tests the built UI against its own Signal K server, so it can install, restart and uninstall without touching yours. */
const BUILD = 'test-results/build'
const UI = `http://localhost:${UI_PORT}/ui/`

export default defineConfig({
  testDir: 'test/e2e',
  // Every test shares one server, and a restart would interrupt the others.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: UI,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    storageState: 'test-results/signed-in.json'
  },
  projects: [
    { name: 'sign in', testMatch: 'signIn.setup.ts', use: { storageState: { cookies: [], origins: [] } } },
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1180, height: 820 } },
      dependencies: ['sign in']
    },
    {
      name: 'phone',
      testMatch: ['layout.spec.ts', 'window.spec.ts'],
      use: { ...devices['Pixel 7'] },
      dependencies: ['sign in']
    }
  ],
  webServer: [
    {
      // Start clean, so a test that stopped halfway can't affect the next run. The server itself is kept.
      command: 'rm -rf .signalk/test/config && node scripts/server.mjs',
      env: {
        PORT: String(SERVER_PORT),
        NMEA0183PORT: String(NMEA0183_PORT),
        TCPSTREAMPORT: String(TCP_STREAM_PORT),
        SIGNALK_DEV_DIR: '.signalk/test'
      },
      url: `${SERVER_URL}/skServer/loginStatus`,
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 }
    },
    {
      command: `npx vite build --outDir ${BUILD} && npx vite preview --outDir ${BUILD} --port ${UI_PORT} --strictPort --no-open`,
      env: { SIGNALK_URL: SERVER_URL },
      url: UI,
      reuseExistingServer: !process.env.CI
    }
  ]
})
