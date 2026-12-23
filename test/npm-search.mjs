// Loaded into each test server before it starts, to keep npm's answers to searches and version lookups and share them between servers.
// npm refuses frequent searches, and Signal K then serves an empty or partial catalog: docs/server-issues.md#a-refused-npm-search-looks-like-an-empty-or-short-catalog.
// Remove this when Signal K reports a failed search and can take its catalog from a file.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const SHARED = /^https:\/\/registry\.npmjs\.org\/-\/(v1\/search\?|package\/.+\/dist-tags$)/
const TRIES = 5

const dir = process.env.NPM_SEARCHES
const fetchFromNpm = globalThis.fetch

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
    const answer = (body) => new Response(body, { headers: { 'Content-Type': 'application/json' } })
    if (fs.existsSync(file)) return answer(fs.readFileSync(file))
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
