// The App Store Connect calls around an upload. testflight.sh gets the profile, and nightly.yml finishes.
//   node scripts/release/testflight.mjs profile "Signal K App Store" <folder>
//   node scripts/release/testflight.mjs finish <build number>
// And one for the build that testers already have, for when only the text changes. tester-notes.yml runs it.
//   node scripts/release/testflight.mjs text docs/native/testers/ios.txt
import { createPrivateKey, sign } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { withText } from './nightly.mjs'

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

async function findApp(api) {
  const app = (await api(`/apps?filter[bundleId]=${APP}`)).find((each) => each.attributes.bundleId === APP)
  if (!app) throw new Error(`App Store Connect has no app ${APP}.`)
  return app
}

/** Sets What to Test. `notesFor` gets what is there now. */
async function setNotes(api, build, notesFor) {
  const languages = await api(`/builds/${build.id}/betaBuildLocalizations`)
  if (!languages.length)
    await api('/betaBuildLocalizations', 'POST', {
      type: 'betaBuildLocalizations',
      attributes: { locale: 'en-US', whatsNew: notesFor('') },
      relationships: { build: { data: { type: 'builds', id: build.id } } }
    })
  for (const each of languages)
    await api(`/betaBuildLocalizations/${each.id}`, 'PATCH', {
      type: 'betaBuildLocalizations',
      id: each.id,
      attributes: { whatsNew: notesFor(each.attributes?.whatsNew ?? '') }
    })
}

/** Puts a new text on the newest build, above what it says has changed. Gives the build's number. */
export async function replaceText(api, text) {
  const app = await findApp(api)
  const query = `filter[app]=${app.id}&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=1`
  const [build] = await api(`/builds?${query}`)
  if (!build) throw new Error('TestFlight has no build.')
  await setNotes(api, build, (now) => withText(text, now, 4000))
  return build.attributes.version
}

/** The notes with the text that is on main now, which may have changed while the build was made. */
function newestText(notes) {
  try {
    execFileSync('git', ['fetch', '--quiet', '--depth=1', 'origin', 'main'], { timeout: 60_000 })
    const text = execFileSync('git', ['show', 'FETCH_HEAD:docs/native/testers/ios.txt'], { encoding: 'utf8' })
    return withText(text, notes, 4000)
  } catch (error) {
    console.log(`::warning::Used the text the build started with: ${error.message.split('\n')[0]}`)
    return notes
  }
}

/** Waits until Apple has processed a build, which is when it reaches testers, then says what changed in it. */
export async function finish(api, number, notesFor, { wait = () => sleep(30_000), tries = 120 } = {}) {
  const app = await findApp(api)
  for (let i = 0; i < tries; i++) {
    // The build is already up, so only a refusal ends the wait. No status means the request never got there.
    const [build] = await api(`/builds?filter[app]=${app.id}&filter[version]=${number}`).catch((error) => {
      if (i === tries - 1 || (error.status < 500 && error.status !== 429)) throw error
      return []
    })
    const state = build?.attributes.processingState
    if (state === 'VALID') return setNotes(api, build, notesFor)
    if (state && state !== 'PROCESSING') throw new Error(`Apple says build ${number} is ${state}.`)
    await wait()
  }
  throw new Error(`Apple is still processing build ${number}.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env } = process
  const api = connect({ keyId: env.ASC_KEY_ID, issuer: env.ASC_ISSUER_ID, key: env.ASC_KEY })
  const [command, first, second] = process.argv.slice(2)
  if (command === 'profile') {
    const { id, content } = await profile(api, first)
    writeFileSync(`${second}/${id}.mobileprovision`, content)
  } else if (command === 'finish') {
    await finish(api, first, () => newestText(env.NOTES))
    console.log(`Build ${first} is on TestFlight.`)
  } else if (command === 'text') {
    const number = await replaceText(api, readFileSync(first, 'utf8'))
    console.log(`Build ${number} has the new text.`)
  } else throw new Error(`Unknown command ${command}`)
}
