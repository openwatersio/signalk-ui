/** Serves nothing itself: the server already serves public/ at /signalk-ui/. This adds the short address /ui. */
module.exports = function (app) {
  let running = false
  let registered = false
  return {
    id: 'signalk-ui',
    name: 'Signal K UI',
    description: 'A new user interface for Signal K',
    schema: { type: 'object', properties: {} },
    start() {
      running = true
      if (registered) return
      registered = true
      // Express can't remove a route, so it stays and steps aside while the plugin is off.
      app.get(['/ui', '/ui/'], (_req, res, next) => (running ? res.redirect('/signalk-ui/') : next()))
    },
    stop() {
      running = false
    }
  }
}
