import { stripVTControlCharacters } from 'node:util'
import { expect, request, test as base } from '@playwright/test'
import { preview } from 'vite'
import { SERVER_URL, UI_PORT } from './ports'
import { BUILD, SIGNED_IN, startServer } from './signalk'

export * from '@playwright/test'
export { SIGNED_IN }

const UI = `http://localhost:${UI_PORT}/ui/`

/**
 * Tries each of these in a step of its own, and goes on after one that fails, so it doesn't hide what is wrong with the rest.
 * Gives up after five, since each can take a while to fail.
 */
export async function tryEach<T>(all: readonly T[], nameOf: (one: T) => string, attempt: (one: T) => Promise<void>) {
  const { errors } = base.info()
  let failed = 0
  for (const [index, one] of all.entries()) {
    const before = errors.length
    const name = nameOf(one)
    await base
      .step(name, () => attempt(one))
      .catch((error: unknown) => expect.soft(stripVTControlCharacters(String(error)), name).toBe('no error'))
    if (errors.length > before && ++failed === 5)
      return expect.soft(all.slice(index + 1).map(nameOf), 'Not tried after five failures').toEqual([])
  }
}

/** Playwright's `test`, signed in to a Signal K server of its worker's own, so tests can change or restart it. */
export const test = base.extend<{ process: void }, { server: void }>({
  server: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads which fixtures this needs from the pattern.
    async ({}, runTests) => {
      process.env.SIGNALK_URL = SERVER_URL
      const ui = await preview({
        build: { outDir: BUILD },
        preview: { port: UI_PORT, strictPort: true, open: false },
        logLevel: 'error'
      })
      try {
        const stop = await startServer()
        try {
          const api = await request.newContext({ baseURL: UI })
          const login = await api.post('/signalk/v1/auth/login', { data: { username: 'admin', password: 'admin' } })
          if (!login.ok()) throw new Error(`Could not sign in: ${login.status()}`)
          await api.storageState({ path: SIGNED_IN })
          await api.dispose()
          await runTests()
        } finally {
          await stop()
        }
      } finally {
        await ui.close()
      }
    },
    { scope: 'worker', auto: true, timeout: 60_000 }
  ],
  // Tells scripts/test-logs/playwright.mjs which process runs each test, so the logs can say what the test used.
  process: [
    // oxlint-disable-next-line no-empty-pattern -- As above.
    async ({}, use, { annotations }) => {
      annotations.push({ type: 'process', description: String(process.pid) })
      await use()
    },
    { auto: true }
  ],
  baseURL: UI,
  storageState: SIGNED_IN
})
