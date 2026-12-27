import type { Page } from '@playwright/test'

/**
 * Reports values to the server as an instrument would, such as `{ 'environment.mode': 'night' }`. An empty path holds what
 * a vessel is, such as its name.
 */
export const report = (page: Page, values: Record<string, unknown>, context = 'vessels.self') =>
  page.evaluate(
    ({ values, context }) =>
      new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/signalk/v1/stream?subscribe=none`)
        // The server answers the closing only after it has read what came before it.
        socket.onclose = () => resolve()
        socket.onerror = () => reject(new Error('Could not connect'))
        socket.onopen = () => {
          const delta = {
            context,
            updates: [{ values: Object.entries(values).map(([path, value]) => ({ path, value })) }]
          }
          socket.send(JSON.stringify(delta))
          socket.close()
        }
      }),
    { values, context }
  )
