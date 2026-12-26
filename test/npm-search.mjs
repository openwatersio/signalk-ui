// Loaded into each test server before it starts, to keep npm's answers to searches and version lookups and share them between servers.
// It also has npm list what the servers start with, and Signal K itself, at the version they have. Otherwise each release of one of those is an update waiting on every server, in tests that expect none.
// npm refuses frequent searches, and Signal K then serves an empty or partial catalog: docs/server-issues.md#a-refused-npm-search-looks-like-an-empty-or-short-catalog.
// Remove the sharing when Signal K reports a failed search and can take its catalog from a file.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const SHARED = /^https:\/\/registry\.npmjs\.org\/-\/(v1\/search\?|package\/.+\/dist-tags$)/
const TRIES = 5

const dir = process.env.NPM_SEARCHES
const fetchFromNpm = globalThis.fetch
/** The folders of packages every test server starts with. A package a test installs is in none of them, so npm's own answer counts for it. */
const startsWith = JSON.parse(process.env.NPM_STARTS_WITH ?? '[]')

/** @param {string} name */
function versionAtStart(name) {
  for (const folder of startsWith) {
    const file = path.join(folder, name, 'package.json')
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).version
  }
}

/** @param {string} url @param {string} body */
function withoutUpdates(url, body) {
  const said = JSON.parse(body)
  const name = url.match(/\/-\/package\/(.+)\/dist-tags$/)?.[1]
  if (name) {
    const version = versionAtStart(decodeURIComponent(name))
    return JSON.stringify(version ? { ...said, latest: version } : said)
  }
  for (const entry of said.objects ?? []) {
    // Signal K skips what has no name or version, so those stay as they are.
    if (entry?.package?.name && entry.package.version)
      entry.package.version = versionAtStart(entry.package.name) ?? entry.package.version
  }
  return JSON.stringify(said)
}

/** @param {string} url @param {RequestInit} [init] */
async function ask(url, init) {
  for (let tried = 1; ; tried++) {
    const res = await fetchFromNpm(url, init)
    if ((res.status !== 429 && res.status < 500) || tried === TRIES) return res
    await sleep(1000 * tried)
  }
}

if (dir) {
  fs.mkdirSync(dir, { recursive: true })
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!SHARED.test(url)) return fetchFromNpm(input, init)
    const file = path.join(dir, `${createHash('sha256').update(url).digest('hex')}.json`)
    const answer = (body) =>
      new Response(withoutUpdates(url, body), { headers: { 'Content-Type': 'application/json' } })
    if (fs.existsSync(file)) return answer(fs.readFileSync(file, 'utf8'))
    const res = await ask(url, init)
    if (!res.ok) {
      if (url.includes('/v1/search?')) fs.appendFileSync(process.env.NPM_REFUSED, `${res.status} ${url}\n`)
      return res
    }
    const body = await res.text()
    // Moved into place, so another server never reads half an answer.
    const partial = `${file}.${process.pid}`
    fs.writeFileSync(partial, body)
    fs.renameSync(partial, file)
    return answer(body)
  }
}
