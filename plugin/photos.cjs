const PHOTOS = require('./backgrounds.json')

// Full is wide enough for a laptop or a tablet at twice the density, and a few hundred kilobytes. Small is for
// choosing among many at once.
const WIDTHS = { full: 2400, small: 480 }

/** Home's background photos, for whatever serves them: this plugin, and the demo in `demo/`. */
module.exports = {
  /** The photos as the UI reads them. `isKept` says which of them can be shown without asking Pexels. */
  list: (isKept) => PHOTOS.map(({ src: _src, ...photo }) => ({ ...photo, kept: isKept(photo) })),
  /** The photo and size at `/backgrounds/<id>.jpg` or `/backgrounds/<id>.small.jpg`, if there is one. */
  at(path) {
    const [, id, small] = /^\/backgrounds\/(\d+)(\.small)?\.jpg$/.exec(path) ?? []
    const photo = PHOTOS.find((each) => String(each.id) === id)
    return photo && { photo, size: small ? 'small' : 'full' }
  },
  sourceOf: (photo, size) => `${photo.src}?auto=compress&cs=tinysrgb&w=${WIDTHS[size]}`
}
