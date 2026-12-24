// The App Store Connect calls around an upload. testflight.sh gets the profile, and nightly.yml finishes.
//   node scripts/release/testflight.mjs profile "Signal K App Store" <folder>
//   node scripts/release/testflight.mjs finish <build number>
import { createPrivateKey, sign } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const APP = 'io.openwaters.signalk'

export function token({ keyId, issuer, key }, now = Date.now()) {
  const seconds = Math.floor(now / 1000)
  const parts = [
    { alg: 'ES256', kid: keyId, typ: 'JWT' },
    { iss: issuer, iat: seconds, exp: seconds + 600, aud: 'appstoreconnect-v1' }
  ]
  const text = parts.map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.')
  const signature = sign('sha256', Buffer.from(text), { key: createPrivateKey(key), dsaEncoding: 'ieee-p1363' })
  return `${text}.${signature.toString('base64url')}`
}

export const connect =
  (credentials) =>
  async (path, method = 'GET', data) => {
    const answer = await fetch(`https://api.appstoreconnect.apple.com/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token(credentials)}`, 'content-type': 'application/json' },
      body: data && JSON.stringify({ data })
    })
    const text = await answer.text()
    if (!answer.ok) {
      const error = new Error(`${method} ${path}: ${answer.status} ${text.slice(0, 500)}`)
      throw Object.assign(error, { status: answer.status })
    }
    return text ? JSON.parse(text).data : undefined
  }

export async function profile(api, name) {
  const found = await api(`/profiles?filter[name]=${encodeURIComponent(name)}&filter[profileState]=ACTIVE`)
  // The filter also finds names that only start the same way.
  const [match, ...rest] = found.filter((each) => each.attributes.name === name)
  if (!match || rest.length) throw new Error(`There should be one active profile named "${name}".`)
  return { id: match.attributes.uuid, content: Buffer.from(match.attributes.profileContent, 'base64') }
}

/** Waits until Apple has processed a build, which is when it reaches testers, then says what changed in it. */
export async function finish(api, number, notes, { wait = () => sleep(30_000), tries = 120 } = {}) {
  const app = (await api(`/apps?filter[bundleId]=${APP}`)).find((each) => each.attributes.bundleId === APP)
  if (!app) throw new Error(`App Store Connect has no app ${APP}.`)
  for (let i = 0; i < tries; i++) {
    // The build is already up, so only a refusal ends the wait. No status means the request never got there.
    const [build] = await api(`/builds?filter[app]=${app.id}&filter[version]=${number}`).catch((error) => {
      if (i === tries - 1 || (error.status < 500 && error.status !== 429)) throw error
      return []
    })
    const state = build?.attributes.processingState
    if (state === 'VALID') {
      const languages = await api(`/builds/${build.id}/betaBuildLocalizations`)
      if (!languages.length)
        await api('/betaBuildLocalizations', 'POST', {
          type: 'betaBuildLocalizations',
          attributes: { locale: 'en-US', whatsNew: notes },
          relationships: { build: { data: { type: 'builds', id: build.id } } }
        })
      for (const each of languages)
        await api(`/betaBuildLocalizations/${each.id}`, 'PATCH', {
          type: 'betaBuildLocalizations',
          id: each.id,
          attributes: { whatsNew: notes }
        })
      return
    }
    if (state && state !== 'PROCESSING') throw new Error(`Apple says build ${number} is ${state}.`)
    await wait()
  }
  throw new Error(`Apple is still processing build ${number}.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env } = process
  const api = connect({ keyId: env.ASC_KEY_ID, issuer: env.ASC_ISSUER_ID, key: env.ASC_KEY })
  const [command, first, folder] = process.argv.slice(2)
  if (command === 'profile') {
    const { id, content } = await profile(api, first)
    writeFileSync(`${folder}/${id}.mobileprovision`, content)
  } else if (command === 'finish') {
    await finish(api, first, env.NOTES)
    console.log(`Build ${first} is on TestFlight.`)
  } else throw new Error(`Unknown command ${command}`)
}
