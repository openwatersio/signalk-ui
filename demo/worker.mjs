import photos from '../plugin/photos.cjs'

const SERVER = 'demo.signalk.org'
const PLUGIN = '/signalk-ui'
// The demo server's public account, which every visitor shares.
const ACCOUNT = { username: 'demo', password: 'demo' }
const SIGNED_OUT = 'signalk-ui-demo-signed-out'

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
      if (url.pathname === '/skServer/loginStatus' && request.method === 'GET') return loginStatus(request)
    }
    const response = await fromServer(request)
    return url.pathname === '/signalk/v1/auth/logout' && response.ok ? staySignedOut(response) : response
  }
}

function fromServer(request) {
  const url = new URL(request.url)
  // Only the host changes. A path resolved against the server's address could name another host, as //example.com does.
  url.protocol = 'https:'
  url.host = SERVER
  url.port = ''
  return fetch(new Request(url, request), { redirect: 'manual' })
}

/** Who is signed in. The UI asks before anything else, so someone who isn't signed in yet is signed in here. */
async function loginStatus(request) {
  const response = await fromServer(request)
  if (!response.ok) return response
  let login = await response.json()
  const headers = new Headers({ 'cache-control': 'no-store' })
  if (login.status !== 'loggedIn' && !request.headers.get('cookie')?.includes(`${SIGNED_OUT}=`)) {
    const signedIn = await fetch(`https://${SERVER}/signalk/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ACCOUNT),
      signal: AbortSignal.timeout(5000)
    }).catch(() => undefined)
    if (signedIn?.ok) {
      for (const cookie of signedIn.headers.getSetCookie()) headers.append('set-cookie', cookie)
      login = { ...login, status: 'loggedIn', username: ACCOUNT.username }
    }
  }
  // As read-only, the UI keeps each visitor's dashboards in their browser. Saved to the account, everyone would share them.
  if (login.username === ACCOUNT.username) login.userLevel = 'readonly'
  return Response.json(login, { headers })
}

/** Without this, someone who signs out would be signed in again at once. It lasts as long as the browser's session. */
function staySignedOut(response) {
  const answer = new Response(response.body, response)
  answer.headers.append('set-cookie', `${SIGNED_OUT}=1; Path=/; Secure; HttpOnly; SameSite=Strict`)
  return answer
}
