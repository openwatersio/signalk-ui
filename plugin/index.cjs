const path = require('node:path')
const backgrounds = require('./backgrounds.cjs')

const ADDRESS = '/ui/'
const WEBAPP = '/signalk-ui'
const FILES = path.join(__dirname, '../dist')

/**
 * Serves the UI at /ui/, can make it the page the server opens with, and keeps Home's background photos.
 *
 * The server mounts every webapp's public/ at its package name, here /signalk-ui/. Ours holds only icons and the
 * home screen manifest, which /ui/ serves too, so everything else asked for there reaches the redirect below.
 */
module.exports = function (app) {
  let running = false
  let registered = false
  const settings = () => app.config?.settings
  const photos = backgrounds(app)

  return {
    id: 'signalk-ui',
    name: 'Signal K UI',
    description: 'A new user interface for Signal K',
    schema: {
      type: 'object',
      properties: {
        landingPage: {
          type: 'boolean',
          title: 'Use as default server landing page',
          description: 'Leaves a landing page set in the server’s own settings alone.',
          default: true
        }
      }
    },
    start(options) {
      running = true
      const wanted = options?.landingPage !== false
      if (wanted && settings() && !settings().landingPage) settings().landingPage = ADDRESS
      if (!wanted) releaseLandingPage()
      photos.start()
      if (registered) return
      registered = true
      // Express can't remove a route, so it stays and steps aside while the plugin is off.
      app.use(ADDRESS.slice(0, -1), (req, res, next) => {
        if (!running || !['GET', 'HEAD'].includes(req.method)) return next()
        // Without the slash, the page's relative addresses would point beside /ui instead of inside it.
        if (req.originalUrl.split('?')[0] === ADDRESS.slice(0, -1)) return res.redirect(ADDRESS)
        const file = req.path === '/' ? 'index.html' : safeDecode(req.path)
        if (file === null) return next()
        res.sendFile(file, { root: FILES }, (error) => error && !res.headersSent && next())
      })
      app.use(WEBAPP, (req, res, next) => {
        if (!running || !['GET', 'HEAD'].includes(req.method)) return next()
        // Kept outside /ui/, so a development build that serves the pages itself still reaches them here.
        if (req.path.startsWith('/backgrounds')) return photos.handle(req, res, next)
        res.redirect(ADDRESS.slice(0, -1) + req.url)
      })
    },
    stop() {
      running = false
      photos.stop()
      releaseLandingPage()
    }
  }

  // The server sometimes saves its settings, ours included, so a landing page of /ui/ counts as ours whoever wrote it.
  function releaseLandingPage() {
    if (settings()?.landingPage === ADDRESS) delete settings().landingPage
  }
}

function safeDecode(urlPath) {
  try {
    return decodeURIComponent(urlPath)
  } catch {
    return null
  }
}
