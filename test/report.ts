import type { Page } from '@playwright/test'

/** Reports values to the server as an instrument would, such as `{ 'environment.mode': 'night' }`. */
export const report = (page: Page, values: Record<string, unknown>) =>
  page.evaluate(
    (values) =>
      new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/signalk/v1/stream?subscribe=none`)
        socket.onerror = () => reject(new Error('Could not connect'))
        socket.onopen = () => {
          const delta = {
            context: 'vessels.self',
            updates: [{ values: Object.entries(values).map(([path, value]) => ({ path, value })) }]
          }
          socket.send(JSON.stringify(delta))
          // Left open long enough for the server to read it.
          setTimeout(() => (socket.close(), resolve()), 250)
        }
      }),
    values
  )
