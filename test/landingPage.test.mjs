import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import landingPage from '../plugin/landingPage.cjs'

let appPath
beforeEach(() => {
  appPath = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-page-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(appPath, { recursive: true, force: true })
})

/** Stands in for the server's own code that saves its settings, and lists what it was asked to save. */
function saves(code = 'app.saved.push(structuredClone(settings)); done()') {
  fs.mkdirSync(path.join(appPath, 'dist/config'), { recursive: true })
  fs.writeFileSync(
    path.join(appPath, 'dist/config/config.js'),
    `exports.writeSettingsFile = (app, settings, done) => { ${code} }`
  )
}

/** As much of the server as answers `/`: its routes in order, its own never passing a request on. */
function server(settings = {}, { routes = ['/admin', '/', '/later'], safe = true } = {}) {
  const app = { config: { appPath, settings, safeToPersistSettings: safe }, saved: [], error: vi.fn() }
  const own = (_req, res) => res.redirect(app.config.settings.landingPage || '/admin/')
  app._router = { stack: routes.map((at) => ({ route: { path: at }, handle: own })) }
  app.get = (at, handle) => app._router.stack.push({ route: { path: at }, handle })
  app.open = () => {
    let to
    const answers = app._router.stack.filter(({ route }) => route.path === '/')
    const next = () => answers.shift().handle({}, { redirect: (address) => (to = address) }, next)
    next()
    return to
  }
  return app
}

it('opens at the server’s address without touching the server’s settings', () => {
  const app = server({ port: 3000 })
  const landing = landingPage(app, '/ui/')
  expect(app.open()).toBe('/admin/')
  landing.set(true)
  expect(app.open()).toBe('/ui/')
  expect(app.config.settings).toEqual({ port: 3000 })
  // The server replaces its settings with a copy when it saves them.
  app.config.settings = { port: 3001 }
  expect(app.open()).toBe('/ui/')
  landing.set(false)
  expect(app.open()).toBe('/admin/')
  landing.set(true)
  expect(app.open()).toBe('/ui/')
  expect(app._router.stack.map(({ route }) => route.path)).toEqual(['/admin', '/', '/', '/later'])
})

it('leaves a landing page someone chose', () => {
  saves()
  const app = server({ landingPage: '/kip/' })
  landingPage(app, '/ui/').set(true)
  expect(app.open()).toBe('/kip/')
  expect(app.saved).toEqual([])
})

it('leaves the server’s address alone once the plugin’s files are gone', () => {
  const app = server()
  landingPage(app, '/ui/').set(true)
  vi.spyOn(fs, 'existsSync').mockImplementation((file) => !file.endsWith('plugin/landingPage.cjs'))
  expect(app.open()).toBe('/admin/')
})

it('removes itself from the saved settings, even while the plugin is off', () => {
  saves()
  const app = server({ landingPage: '/ui/', port: 3000 })
  landingPage(app, '/ui/')
  expect(app.config.settings).toEqual({ port: 3000 })
  expect(app.saved).toEqual([{ port: 3000 }])
  expect(app.error).not.toHaveBeenCalled()
})

it('saves nothing when the server’s settings aren’t the ones in its file', () => {
  saves()
  const app = server({ landingPage: '/ui/' }, { safe: false })
  landingPage(app, '/ui/')
  expect(app.config.settings).toEqual({})
  expect(app.saved).toEqual([])
  expect(app.error).toHaveBeenCalledWith(expect.stringContaining('"landingPage": "/ui/"'))
})

it('says what to remove by hand when it can’t be saved', () => {
  const missing = server({ landingPage: '/ui/' })
  landingPage(missing, '/ui/')
  expect(missing.error).toHaveBeenCalledWith(expect.stringContaining('"landingPage": "/ui/"'))

  saves("done(new Error('disk full'))")
  const full = server({ landingPage: '/ui/' })
  landingPage(full, '/ui/')
  expect(full.error).toHaveBeenCalledWith(expect.stringContaining('disk full'))
})

it('carries on without a route of the server’s that it knows', () => {
  const app = server({}, { routes: [] })
  landingPage(app, '/ui/').set(true)
  expect(app.error).toHaveBeenCalled()
})
