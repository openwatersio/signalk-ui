const fs = require('node:fs')
const path = require('node:path')
const PHOTOS = require('./backgrounds.json')

// Full is wide enough for a laptop or a tablet at twice the density, and a few hundred kilobytes. Small is for
// choosing among many at once.
const WIDTHS = { full: 2400, small: 480 }
// A boat's link can be slow and thin, so only a few photos come down it at once, and none is waited on forever.
const AT_ONCE = 4
const TIMEOUT_MS = 60_000
const DAY_MS = 86_400_000
const PEXELS = 'images.pexels.com'

/**
 * Home's background photos. They come from Pexels, which doesn't allow handing its files on, so the package holds
 * only the list. The boat fetches a photo the first time a device asks for it and keeps it, so every device on board
 * gets it from the boat from then on, online or not.
 */
module.exports = function backgrounds(app) {
  // The server gives a plugin its data folder only once it has been made, so this is set on start. Without one,
  // such as on a disk that is full, there are no photos and the rest of the plugin carries on.
  let dir
  const fileOf = (id, size = 'full') => path.join(dir, size === 'full' ? `${id}.jpg` : `${id}.${size}.jpg`)
  const fetching = new Map()
  // Photos Pexels no longer has, and when it said so, so it isn't asked for them again that day.
  const gone = new Map()
  const isGone = (id) => Date.now() - (gone.get(id) ?? -Infinity) < DAY_MS
  let busy = 0
  const waiting = []

  /** Runs `task` when fewer than `AT_ONCE` others are running. */
  function inTurn(task) {
    return new Promise((resolve, reject) => {
      const run = () => {
        busy++
        task()
          .then(resolve, reject)
          .finally(() => {
            busy--
            waiting.shift()?.()
          })
      }
      if (busy < AT_ONCE) run()
      else waiting.push(run)
    })
  }

  async function download(photo, size, file) {
    const response = await fetch(`${photo.src}?auto=compress&cs=tinysrgb&w=${WIDTHS[size]}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    // Pexels no longer has it. Any other answer may be a passing trouble.
    // The answer has to be Pexels' own: a marina's network can answer for any address with a page of its own.
    const isPexels = !response.redirected && new URL(response.url).hostname === PEXELS
    if (isPexels && (response.status === 404 || response.status === 410)) {
      gone.set(photo.id, Date.now())
      throw new Error('Pexels no longer has the photo')
    }
    if (!response.ok) throw new Error(`Pexels answered ${response.status}`)
    // A marina's sign-in page answers for any address, and kept as a photo it would never be fetched again.
    if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('Pexels sent something else')
    // Written beside its place and moved, so a photo that stopped halfway is never served.
    const partial = `${file}.part`
    try {
      await fs.promises.writeFile(partial, Buffer.from(await response.arrayBuffer()))
      await fs.promises.rename(partial, file)
    } catch (error) {
      await fs.promises.rm(partial, { force: true })
      throw error
    }
  }

  /** Fetches one photo at one size, once, however many ask for it at the same time. */
  function keep(photo, size) {
    const file = fileOf(photo.id, size)
    if (fs.existsSync(file)) return Promise.resolve()
    if (!fetching.has(file)) {
      const done = inTurn(() => download(photo, size, file)).finally(() => fetching.delete(file))
      fetching.set(file, done)
    }
    return fetching.get(file)
  }

  return {
    start() {
      try {
        dir = path.join(app.getDataDirPath(), 'backgrounds')
        fs.mkdirSync(dir, { recursive: true })
      } catch (error) {
        dir = undefined
        app.error?.(`Home’s background photos are off: ${error.message}`)
      }
    },
    stop() {},
    /** `/backgrounds` lists the photos, `/backgrounds/<id>.jpg` is one of them, and `<id>.small.jpg` a small copy. */
    async handle(req, res, next) {
      if (req.path === '/backgrounds') {
        if (!dir) return res.json({ photos: [] })
        // `kept` says the boat already has the photo, so it shows without the internet.
        const kept = new Set(fs.readdirSync(dir))
        return res.json({
          photos: PHOTOS.map(({ src: _src, ...photo }) => ({ ...photo, kept: kept.has(`${photo.id}.jpg`) }))
        })
      }
      const [, id, small] = /^\/backgrounds\/(\d+)(\.small)?\.jpg$/.exec(req.path) ?? []
      const photo = PHOTOS.find((each) => String(each.id) === id)
      if (!photo) return next()
      if (!dir) return res.sendStatus(503)
      const size = small ? 'small' : 'full'
      if (isGone(photo.id)) return res.sendStatus(404)
      // Asking about a photo doesn't fetch it: the answer says whether the boat has it.
      if (req.method === 'HEAD' && !fs.existsSync(fileOf(photo.id, size))) return res.sendStatus(503)
      try {
        await keep(photo, size)
      } catch {
        // Not found says the photo is gone for good, and unavailable that the boat couldn't reach Pexels.
        return res.sendStatus(isGone(photo.id) ? 404 : 503)
      }
      // A photo never changes, so a browser needn't ask for it again.
      res.sendFile(
        fileOf(photo.id, size),
        { maxAge: '30d', immutable: true },
        (error) => error && !res.headersSent && next()
      )
    }
  }
}
