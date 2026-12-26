// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildNumber, contentsOf, isWanted, lastUploads, notesFrom, withText } from './nightly.mjs'
import { signIn, upload } from './play.mjs'
import { connect, finish, profile, replaceText, token } from './testflight.mjs'

afterEach(() => vi.unstubAllGlobals())

describe('buildNumber', () => {
  it('is the date and the quarter hour, in UTC', () => {
    expect(buildNumber(new Date('2026-12-23T09:15:00Z'))).toBe('26122337')
    expect(buildNumber(new Date('2027-01-02T00:14:59Z'))).toBe('27010200')
  })

  it('stays below the largest number Google Play takes', () => {
    expect(Number(buildNumber(new Date('2099-12-31T23:59:00Z')))).toBeLessThan(2_100_000_000)
  })
})

describe('lastUploads', () => {
  const jobs = {
    3: [
      { name: 'Upload iOS', conclusion: 'failure' },
      { name: 'Upload Android', conclusion: 'success' }
    ],
    2: [
      { name: 'Upload iOS', conclusion: 'success' },
      { name: 'Upload Android', conclusion: 'skipped' }
    ],
    1: [{ name: 'Upload iOS', conclusion: 'success' }]
  }
  const runs = [3, 2, 1].map((id) => ({ id, head_sha: `commit ${id}` }))

  it('finds each app’s newest upload, though another part of its run failed', async () => {
    const jobsOf = vi.fn(async (id) => jobs[id])
    expect(await lastUploads(runs, jobsOf)).toEqual({
      found: { android: 'commit 3', ios: 'commit 2' },
      unsure: new Set(['ios'])
    })
    expect(jobsOf).toHaveBeenCalledTimes(2)
  })

  it('is unsure of a run that was cancelled after our Mac or GitHub’s had begun', async () => {
    const unsureAfter = async (...jobs) => [...(await lastUploads(runs.slice(0, 1), async () => jobs)).unsure]
    const last = { name: 'Upload iOS', conclusion: 'skipped' }
    expect(await unsureAfter({ name: 'Upload on our Mac / Upload', conclusion: 'cancelled' }, last)).toEqual(['ios'])
    expect(await unsureAfter({ name: "Upload on GitHub's Mac / Upload", conclusion: 'success' })).toEqual(['ios'])
    expect(await unsureAfter({ name: 'Upload on our Mac', conclusion: 'skipped' }, last)).toEqual([])
    expect(readFileSync('.github/workflows/nightly.yml', 'utf8').match(/^ {4}name: Upload on /gm)).toHaveLength(2)
  })

  it('finds nothing before the first one', async () =>
    expect(await lastUploads([], async () => [])).toEqual({ found: {}, unsure: new Set() }))
})

it('leaves out only the notes beside an app’s code', () => {
  for (const app of ['ios', 'android']) {
    const files = execFileSync('git', ['ls-files', ...contentsOf(app)], { encoding: 'utf8' })
      .trim()
      .split('\n')
    const all = execFileSync('git', ['ls-files', '--', app], { encoding: 'utf8' }).trim().split('\n')
    const left = all.filter((file) => !files.includes(file))
    expect(left).toEqual(
      [`${app}/.gitignore`, `${app}/README.md`, `${app}/parity.md`].filter((file) => all.includes(file))
    )
    expect(files).toContain(`${app}/contract/starter-set.md`)
  }
})

describe('isWanted', () => {
  const nightly = { app: 'ios', event: 'schedule', scheduled: 'android, ios', isChanged: true }

  it('uploads a changed app that is switched on', () => {
    expect(isWanted(nightly)).toBe(true)
    expect(isWanted({ ...nightly, isChanged: false })).toBe(false)
    expect(isWanted({ ...nightly, scheduled: 'android' })).toBe(false)
    expect(isWanted({ ...nightly, scheduled: undefined })).toBe(false)
  })

  it('uploads what someone asks for, changed or not', () => {
    const byHand = { app: 'ios', event: 'workflow_dispatch', isChanged: false }
    expect(isWanted({ ...byHand, chosen: 'ios' })).toBe(true)
    expect(isWanted({ ...byHand, chosen: 'both' })).toBe(true)
    expect(isWanted({ ...byHand, chosen: 'android' })).toBe(false)
  })
})

describe('notesFrom', () => {
  it('puts the changes under the text, as many of the newest as fit', () => {
    const all = 'About\n\nNew in this build:\n• Newest 🚢\n• Older'
    expect(notesFrom('About\n', ['Newest 🚢', 'Older'], all.length)).toBe(all)
    expect(notesFrom('About', ['Newest 🚢', 'Older'], all.length - 1)).toBe('About\n\nNew in this build:\n• Newest 🚢')
    expect(notesFrom('About', ['Newest', 'Older'], 20)).toBe('About')
    expect(notesFrom('About', [], 100)).toBe('About')
  })

  it('refuses a text that is too long or empty, or that looks like the changes', () => {
    expect(() => notesFrom('About', [], 4)).toThrow('the most is 4')
    expect(() => notesFrom(' \n', ['Newest'], 100)).toThrow('empty')
    expect(() => notesFrom('New in this build: all of it', [], 100)).toThrow("can't say")
  })

  it('swaps the text, and drops the oldest changes that no longer fit', () => {
    const notes = notesFrom('About', ['Newest', 'Older'], 100)
    expect(withText('Another', notes, 100)).toBe('Another\n\nNew in this build:\n• Newest\n• Older')
    expect(withText('Another', notes, notes.length)).toBe('Another\n\nNew in this build:\n• Newest')
    expect(withText('Another', notes.replaceAll('\n', '\r\n'), 100)).toBe(withText('Another', notes, 100))
    expect(withText('Another', 'About', 100)).toBe('Another')
  })

  it.each([
    ['ios', 4000],
    ['android', 500]
  ])('has a text for %s that leaves room for a change', (app, limit) => {
    const text = readFileSync(`docs/native/testers/${app}.txt`, 'utf8')
    expect(notesFrom(text, ['A'.repeat(60)], limit)).toContain('AAA')
  })
})

/** Answers each request with the first reply whose key its method and address contain. */
function answer(replies) {
  const asked = []
  vi.stubGlobal('fetch', async (url, { method = 'GET', body } = {}) => {
    asked.push({ method, url: String(url), body })
    const [, reply] = Object.entries(replies).find(([key]) => `${method} ${url}`.includes(key)) ?? []
    if (reply === undefined) return new Response('no such thing', { status: 404 })
    return reply instanceof Response ? reply : Response.json(reply)
  })
  return asked
}

describe('Google Play', () => {
  const build = { token: 't', app: 'an.app', bundle: Buffer.from('x'), number: '26122337', notes: 'New' }
  const edit = {
    '/bundles?': { versionCode: 26122337 },
    'PUT ': {},
    'GET ': { track: 'internal', releases: [{ versionCodes: ['26122237'] }] },
    ':commit': {},
    'DELETE ': {},
    'POST https://androidpublisher.googleapis.com/androidpublisher/v3/applications/an.app/edits': { id: 'e1' }
  }

  it('signs in with GitHub’s word for the job', async () => {
    const asked = answer({
      'github.test': { value: 'jwt' },
      'sts.googleapis.com': { access_token: 'federated' },
      ':generateAccessToken': { accessToken: 'play' }
    })
    const env = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://github.test/?a=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'r' }
    expect(await signIn({ provider: 'projects/1/p', account: 'a@b', env })).toBe('play')
    expect(asked[0].url).toContain(encodeURIComponent('https://iam.googleapis.com/projects/1/p'))
    expect(JSON.parse(asked[1].body)).toMatchObject({
      subjectToken: 'jwt',
      audience: '//iam.googleapis.com/projects/1/p'
    })
  })

  it('uploads to internal testing, and commits last', async () => {
    const asked = answer(edit)
    await upload(build)
    const track = asked.find(({ method }) => method === 'PUT')
    expect(track.url).toMatch(/\/tracks\/internal$/)
    expect(JSON.parse(track.body).releases[0]).toMatchObject({ versionCodes: ['26122337'], status: 'completed' })
    expect(asked.at(-1).url).toMatch(/e1:commit$/)
  })

  it('drops the edit when something fails', async () => {
    const asked = answer({ ...edit, 'PUT ': new Response('not allowed', { status: 403 }) })
    await expect(upload(build)).rejects.toThrow('403 not allowed')
    expect(asked.at(-1).method).toBe('DELETE')
    expect(asked.some(({ url }) => url.endsWith(':commit'))).toBe(false)
  })

  it('never takes testers back to an older build', async () => {
    const asked = answer({ ...edit, 'GET ': { releases: [{ versionCodes: ['26122437'] }] } })
    await expect(upload(build)).rejects.toThrow('already have build 26122437')
    expect(asked.map(({ method }) => method)).toEqual(['POST', 'GET', 'DELETE'])
  })

  it('refuses a bundle that is not the one this run built', async () => {
    answer({ ...edit, '/bundles?': { versionCode: 1 } })
    await expect(upload(build)).rejects.toThrow('The bundle is 1')
  })
})

describe('TestFlight', () => {
  it('signs its requests the way Apple checks them', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const key = privateKey.export({ type: 'pkcs8', format: 'pem' })
    const [header, claims, signature] = token({ keyId: 'k', issuer: 'i', key }, 1_000_000).split('.')
    expect(JSON.parse(Buffer.from(claims, 'base64url'))).toMatchObject({ iss: 'i', iat: 1000, exp: 1600 })
    const check = { key: publicKey, dsaEncoding: 'ieee-p1363' }
    expect(verify('sha256', Buffer.from(`${header}.${claims}`), check, Buffer.from(signature, 'base64url'))).toBe(true)
  })

  it('takes only the profile with that exact name', async () => {
    const named = (name) => ({ attributes: { name, uuid: name, profileContent: 'eA==' } })
    const api = async () => [named('Signal K App Store 2'), named('Signal K App Store')]
    expect((await profile(api, 'Signal K App Store')).id).toBe('Signal K App Store')
    await expect(profile(api, 'Signal K')).rejects.toThrow('one active profile')
  })

  const app = { id: 'a', attributes: { bundleId: 'io.openwaters.signalk' } }
  const apple = (...states) => {
    const patched = []
    const api = async (path, method, data) => {
      if (method === 'PATCH') return void patched.push(data.attributes.whatsNew)
      if (path.startsWith('/apps')) return [app]
      if (path.includes('betaBuildLocalizations')) return [{ id: 'en' }]
      const state = states.shift()
      if (state instanceof Error) throw state
      return state ? [{ id: 'b', attributes: { processingState: state } }] : []
    }
    return { api, patched }
  }
  const quick = { wait: async () => {}, tries: 5 }

  it('replaces the text of the newest build, and keeps what it says has changed', async () => {
    const replace = async (whatsNew) => {
      const patched = []
      const api = async (path, method, data) => {
        if (method === 'PATCH') return void patched.push(data.attributes.whatsNew)
        if (path.startsWith('/apps')) return [app]
        if (path.includes('betaBuildLocalizations')) return [{ id: 'en', attributes: { whatsNew } }]
        expect(path).toContain('sort=-uploadedDate')
        return [{ id: 'b', attributes: { version: '26122462' } }]
      }
      expect(await replaceText(api, 'Text\n')).toBe('26122462')
      return patched
    }
    expect(await replace('Old\n\nNew in this build:\n• One')).toEqual(['Text\n\nNew in this build:\n• One'])
    expect(await replace('The latest build.')).toEqual(['Text'])
    expect(await replace(null)).toEqual(['Text'])
  })

  it('waits for Apple, through a failed answer, then says what changed', async () => {
    const { api, patched } = apple(undefined, Object.assign(new Error('busy'), { status: 503 }), 'PROCESSING', 'VALID')
    let isValid = false
    const watched = async (...request) => {
      const reply = await api(...request)
      if (request[0].startsWith('/builds?')) isValid = reply[0]?.attributes.processingState === 'VALID'
      return reply
    }
    await finish(watched, '1', () => (isValid ? 'New' : 'Too early'), quick)
    expect(patched).toEqual(['New'])
  })

  it('fails when Apple turns the build down, refuses the key or never finishes', async () => {
    await expect(finish(apple('INVALID').api, '1', () => 'New', quick)).rejects.toThrow('INVALID')
    const refused = Object.assign(new Error('no key'), { status: 401 })
    await expect(finish(apple(refused).api, '1', () => 'New', quick)).rejects.toThrow('no key')
    await expect(finish(apple().api, '1', () => 'New', quick)).rejects.toThrow('still processing')
  })

  it('keeps waiting through Apple’s own errors and lost requests, and adds notes where there are none', async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const api = connect({ keyId: 'k', issuer: 'i', key: privateKey.export({ type: 'pkcs8', format: 'pem' }) })
    const builds = [
      () => new Response('busy', { status: 503 }),
      () => Promise.reject(new TypeError('fetch failed')),
      () => Response.json({ data: [{ id: 'b', attributes: { processingState: 'VALID' } }] })
    ]
    const posted = []
    vi.stubGlobal('fetch', async (url, { method, body }) => {
      if (method === 'POST') return (posted.push(JSON.parse(body).data), Response.json({ data: {} }))
      if (url.includes('/apps?')) return Response.json({ data: [app] })
      return url.includes('/builds?') ? builds.shift()() : Response.json({ data: [] })
    })
    await finish(api, '1', () => 'New', quick)
    expect(posted).toMatchObject([{ attributes: { locale: 'en-US', whatsNew: 'New' } }])

    const refused = vi.fn(() => new Response('no', { status: 401 }))
    vi.stubGlobal('fetch', async (url) => (url.includes('/apps?') ? Response.json({ data: [app] }) : refused()))
    await expect(finish(api, '1', () => 'New', quick)).rejects.toThrow('401')
    expect(refused).toHaveBeenCalledTimes(1)
  })
})
