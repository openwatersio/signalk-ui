const fs = require('node:fs')
const path = require('node:path')

/**
 * Opens `address` at the server's own address, unless the server's settings name another page.
 *
 * The server has a `landingPage` setting for this, but every save writes all of its settings to disk. One set here
 * would stay there after this plugin is uninstalled, and lead to a page that is gone. So the request is answered here
 * and the setting is left alone.
 */
module.exports = function landingPage(app, address) {
  let isOn = false
  let isPlaced = false
  forget(app, address)

  return {
    set(wanted) {
      isOn = wanted
      if (isOn && !isPlaced) isPlaced = place()
    }
  }

  /** Puts a route ahead of the server's own for `/`, which is there first and never passes a request on. */
  function place() {
    const routes = app._router?.stack
    const server = routes?.findIndex(({ route }) => route?.path === '/') ?? -1
    if (server < 0) {
      app.error?.(`Can’t open ${address} at the server’s own address`)
      return false
    }
    app.get('/', (req, res, next) => {
      // Uninstalling deletes this plugin's files, but the server runs it until it restarts.
      if (!isOn || app.config.settings?.landingPage || !fs.existsSync(__filename)) return next()
      res.redirect(address)
    })
    routes.splice(server, 0, routes.pop())
    return true
  }
}

/**
 * Removes `address` from the server's settings, where a save can have put it while a plugin had it set. Runs even while
 * the plugin is off, when that page is already gone.
 */
function forget(app, address) {
  const { settings, appPath, safeToPersistSettings } = app.config ?? {}
  if (settings?.landingPage !== address) return
  delete settings.landingPage
  const failed = ({ message }) =>
    app.error?.(`Can’t remove "landingPage": "${address}" from the server’s settings.json: ${message}`)
  // Running on sample data, or on settings that didn't come from its file, the server has nothing it may save.
  if (safeToPersistSettings !== true) return failed({ message: 'the server isn’t running on its saved settings' })
  try {
    // The server gives plugins no way to save its settings. Its own function waits for the saves already on their way.
    const { writeSettingsFile } = require(path.join(appPath, 'dist/config/config.js'))
    writeSettingsFile(app, settings, (error) => error && failed(error))
  } catch (error) {
    failed(error)
  }
}
