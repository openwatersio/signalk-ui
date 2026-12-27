import photos from '../plugin/photos.cjs'

const SERVER = 'demo.signalk.org'
const PLUGIN = '/signalk-ui'

/**
 * Puts this UI in front of Signal K's demo server, at one address, as if its plugin were installed there. Cloudflare
 * serves the built UI at /ui/ itself, and everything else comes here.
 */
export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (['GET', 'HEAD'].includes(request.method)) {
      if (url.pathname === '/') return Response.redirect(new URL('/ui/', url), 302)
      if (url.pathname === `${PLUGIN}/backgrounds`) return Response.json({ photos: photos.list(() => false) })
      const asked = url.pathname.startsWith(PLUGIN) && photos.at(url.pathname.slice(PLUGIN.length))
      // Pexels doesn't allow handing its files on, so the browser gets them from there.
      if (asked) return Response.redirect(photos.sourceOf(asked.photo, asked.size), 302)
    }
    // Only the host changes. A path resolved against the server's address could name another host, as //example.com does.
    url.protocol = 'https:'
    url.host = SERVER
    url.port = ''
    return fetch(new Request(url, request), { redirect: 'manual' })
  }
}
