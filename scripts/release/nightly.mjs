// Decides what tonight's run uploads. See docs/native/releasing.md.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const APPS = { ios: 'Upload iOS', android: 'Upload Android' }

/**
 * The date and the quarter hour, in UTC: 26122337 is December 23, 2026, at 09:15. It only goes up, so neither store sees
 * a number twice, and it stays below the largest one Google Play takes.
 */
export function buildNumber(date) {
  const quarter = Math.floor((date.getUTCHours() * 60 + date.getUTCMinutes()) / 15)
  return [date.getUTCFullYear() % 100, date.getUTCMonth() + 1, date.getUTCDate(), quarter]
    .map((part) => String(part).padStart(2, '0'))
    .join('')
}

/**
 * The commit each app was last uploaded from, and whether testers might have a newer build than that: an upload can fail
 * after the store has taken it. It only looks through recent runs, so an app nobody has changed goes up
 * again after about a month, before TestFlight's 90 days are over.
 */
export async function lastUploads(runs, jobsOf) {
  const found = {}
  const unsure = new Set()
  for (const run of runs) {
    const missing = Object.entries(APPS).filter(([app]) => !found[app])
    if (!missing.length) break
    const jobs = await jobsOf(run.id)
    for (const [app, name] of missing) {
      const isUpload = (job) => job.name === name || (app === 'ios' && job.name.startsWith('Upload on '))
      if (jobs.some((job) => job.name === name && job.conclusion === 'success')) found[app] = run.head_sha
      else if (jobs.some((job) => isUpload(job) && job.conclusion !== 'skipped')) unsure.add(app)
    }
  }
  return { found, unsure }
}

/** What comes before the changes in the notes, so that the text above it can be replaced. */
const CHANGES = 'New in this build:'

/** What testers read: the text for every build, then a line for each pull request, newest first, as many as fit. */
export function notesFrom(text, titles, limit) {
  return join(
    text,
    titles.map((title) => `• ${title}`),
    limit
  )
}

/** The same notes with another text above the changes. */
export function withText(text, notes, limit) {
  const lines = notes.split(/\r?\n/)
  const at = lines.indexOf(CHANGES)
  return join(text, at < 0 ? [] : lines.slice(at + 1).filter(Boolean), limit)
}

function join(text, lines, limit) {
  const about = text.trim()
  if (!about) throw new Error('The text for testers is empty.')
  if (about.includes(CHANGES)) throw new Error(`The text for testers can't say "${CHANGES}" itself.`)
  if (about.length > limit)
    throw new Error(`The text for testers is ${about.length} characters, and the most is ${limit}.`)
  const kept = [...lines]
  const notes = () => [about, '', CHANGES, ...kept].join('\n')
  while (kept.length && notes().length > limit) kept.pop()
  return kept.length ? notes() : about
}

/** @param event schedule, or workflow_dispatch when someone starts it. */
export function isWanted({ app, event, chosen, scheduled, isChanged }) {
  if (event !== 'schedule') return chosen === app || chosen === 'both'
  return (scheduled ?? '').split(/[\s,]+/).includes(app) && isChanged
}

/** An app's folder, without the files beside its code that only people and git read, as in affects-native.sh. */
export const contentsOf = (app) => ['--', app, `:(exclude,glob)${app}/*.md`, `:(exclude)${app}/.gitignore`]

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const isKnown = (commit) => {
  try {
    git('cat-file', '-e', `${commit}^{commit}`)
    return true
  } catch {
    return false
  }
}

/** Titles of what was merged into an app since a commit. A merge commit's own subject only names the branch. */
function titlesSince(since, app) {
  if (!since) return []
  const log = git('log', '--first-parent', '--format=%s%x1f%b%x1e', `${since}..HEAD`, ...contentsOf(app))
  return log
    .split('\x1e')
    .map((entry) => entry.trim().split('\x1f'))
    .filter(([subject]) => subject)
    .map(([subject, body = '']) => (subject.startsWith('Merge ') && body.trim().split('\n')[0]) || subject)
}

async function main() {
  const { env } = process
  const repo = `https://api.github.com/repos/${env.GITHUB_REPOSITORY}`
  const get = async (path) => {
    const answer = await fetch(repo + path, { headers: { authorization: `Bearer ${env.GH_TOKEN}` } })
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${path}`)
    return answer.json()
  }
  const { workflow_runs: runs } = await get('/actions/workflows/nightly.yml/runs?branch=main&per_page=30')
  const others = runs.filter((run) => String(run.id) !== env.GITHUB_RUN_ID)
  const { found, unsure } = await lastUploads(
    others,
    async (id) => (await get(`/actions/runs/${id}/attempts/1/jobs?per_page=100`)).jobs
  )

  const outputs = { number: buildNumber(new Date()) }
  for (const app of Object.keys(APPS)) {
    const since = found[app] && isKnown(found[app]) ? found[app] : undefined
    const isChanged = !since || unsure.has(app) || git('diff', '--name-only', since, 'HEAD', ...contentsOf(app)) !== ''
    const isUploading = isWanted({
      app,
      event: env.GITHUB_EVENT_NAME,
      chosen: env.CHOSEN,
      scheduled: env.NIGHTLY_APPS,
      isChanged
    })
    outputs[app] = String(isUploading)
    if (isUploading) {
      const text = readFileSync(`docs/native/testers/${app}.txt`, 'utf8')
      outputs[`${app}_notes`] = notesFrom(text, titlesSince(since, app), app === 'android' ? 500 : 4000)
    }
    console.log(
      `${app}: ${isUploading ? `uploading ${outputs.number}` : 'nothing to upload'}, last from ${since ?? 'no commit'}`
    )
  }
  for (const [name, value] of Object.entries(outputs)) {
    // Titles are other people's text, so the marker that ends one can't be guessed.
    const end = randomUUID()
    appendFileSync(env.GITHUB_OUTPUT, `${name}<<${end}\n${value}\n${end}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
