// Three switches that take a write the three ways Signal K knows: at once, after a while, and not at all.
const SWITCHES = 'electrical.switches'
const SLOW_MS = 1500

module.exports = (app) => {
  const id = 'signalk-test-switch'
  const timers = new Set()
  const report = (path, value) => app.handleMessage(id, { updates: [{ values: [{ path, value }] }] })
  const takes = (name, handler) => {
    const path = `${SWITCHES}.${name}.state`
    report(path, false)
    app.registerPutHandler('vessels.self', path, (_context, _path, value, done) => handler(path, value, done))
  }
  return {
    id,
    name: 'Test switches',
    schema: { type: 'object', properties: {} },
    start() {
      takes('cabinLight', (path, value) => {
        report(path, value)
        return { state: 'COMPLETED', statusCode: 200 }
      })
      takes('windlass', (path, value, done) => {
        const timer = setTimeout(() => {
          timers.delete(timer)
          report(path, value)
          done({ state: 'COMPLETED', statusCode: 200 })
        }, SLOW_MS)
        timers.add(timer)
        return { state: 'PENDING' }
      })
      takes('horn', () => ({ state: 'COMPLETED', statusCode: 502, message: 'The relay did not answer' }))
    },
    stop() {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    }
  }
}
