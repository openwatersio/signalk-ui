// Keeps CI from testing the iOS app more often than it has to. See docs/native/ci-mac.md.
//
//   node scripts/ios-runs.mjs look          whether the same files have passed, and what this run is the first to test
//   node scripts/ios-runs.mjs stop-older    stops the runs of older commits that are still in line for a Mac
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const big = { encoding: 'utf8', maxBuffer: 1024 ** 3 }
const git = (...args) => execFileSync('git', args, big).trimEnd()

/** The files among these that the iOS tests read, as affects-native.sh has it. */
function thatCount(files) {
  try {
    return execFileSync('scripts/affects-native.sh', ['ios', 'list'], { ...big, input: files.join('\n') })
      .trimEnd()
      .split('\n')
  } catch (error) {
    // It printed nothing, so none of them count.
    if (error.status === 1) return []
    throw error
  }
}

/**
 * A change to these runs no iOS tests, but a pass is only for what it ran with, and only by the rules it was recorded by.
 * The servers under test load this checkout as a plugin. Git puts names with unusual letters in quotes.
 */
const isAlsoPartOfIt = (file) => /^"?plugin\//.test(file) || ['package.json', 'scripts/ios-runs.mjs'].includes(file)

/** Names what the iOS tests run with at a commit. Two commits with the same name have the same files. */
export function filesOf(commit) {
  const listed = new Map(
    git('ls-tree', '-r', commit)
      .split('\n')
      .map((line) => [line.slice(line.indexOf('\t') + 1), line])
  )
  const all = [...listed.keys()]
  const lines = [...thatCount(all), ...all.filter(isAlsoPartOfIt)].map((file) => listed.get(file))
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 20)
}

/** The run that a record of a pass came from. Forks and other workflows can leave one too, and those don't count. */
export async function runOf(artifacts, call) {
  const isOwn = ({ expired, workflow_run: run }) =>
    expired === false && run?.repository_id > 0 && run.head_repository_id === run.repository_id
  for (const { workflow_run: from } of artifacts.filter(isOwn)) {
    const { path } = await call('GET', `runs/${from.id}`)
    if (/^\.github\/workflows\/(native|nightly)\.yml(@|$)/.test(path)) return from.id
  }
}

/**
 * The merges up to this commit that changed those files since the last commit whose files passed, newest first, and
 * whether there was such a commit among the last 50.
 */
export async function mergesSince(commit, hasPassed) {
  const commits = git('rev-list', '--first-parent', '--max-count=51', commit).split('\n')
  const merges = []
  let files = filesOf(commits[0])
  for (const [index, older] of commits.slice(1).entries()) {
    const before = filesOf(older)
    if (before !== files) {
      merges.push(commits[index])
      if (await hasPassed(before)) return { merges, isComplete: true }
    }
    files = before
  }
  return { merges, isComplete: false }
}

/**
 * A commit's pull request, or the start of its own name, and its title. Titles are other people's text, and GitHub reads
 * commands such as ##[set-output] anywhere in a line of a log, so what those are made of is left out.
 */
export function describe(commit) {
  const [subject, ...body] = git('log', '-1', '--format=%s%n%b', commit).split('\n')
  const number = subject.match(/^Merge pull request (#\d{1,9}) /)?.[1]
  const title = ((number ? body.find(Boolean) : subject) ?? '').slice(0, 200)
  return {
    name: number ?? commit.slice(0, 7),
    title: title
      .replace(/[[\]<>#`|]/g, '')
      .replace(/::+/g, '')
      .trim()
  }
}

const isOpen = ({ status }) => status !== 'completed'
const isIOS = ({ name }) => name.startsWith('iOS app')
const isOnOurs = ({ name }) => /^iOS app (again )?on our Mac/.test(name)
const isFinding = ({ name }) => name.startsWith('Find a Mac')

/** Whether a run is about to test the app, or doing so. */
export const isTesting = (jobs) => jobs.some((job) => isOpen(job) && (isIOS(job) || isFinding(job)))

/** Whether its tests of the app have passed. */
const hasTested = (jobs) => jobs.some((job) => isIOS(job) && job.conclusion === 'success')

/** Whether something has gone wrong in a run, even if other jobs go on. */
export function hasGoneWrong(jobs) {
  const isFine = ({ conclusion }) => ['success', 'skipped'].includes(conclusion)
  // GitHub calls a job cancelled when it had no machine for it, or when it ran out of time.
  if (jobs.some((job) => !isFinding(job) && !isOnOurs(job) && !isOpen(job) && !isFine(job))) return true
  // A job that lost our Mac has failed too, but none of its steps have, and then the run is in line again.
  return jobs.some((job) => isOnOurs(job) && job.steps?.some(({ conclusion }) => conclusion === 'failure'))
}

/**
 * What to do with an older run: stop it if it only waits for a Mac, leave it if its tests have one or something has gone
 * wrong, and otherwise look again, because its other jobs may be the only ones to test their part of that commit.
 */
export function whatToDo(jobs) {
  if (hasGoneWrong(jobs) || jobs.some((job) => isIOS(job) && isOpen(job))) return 'leave'
  const others = ['Check pins', 'iOS core', 'Android'].map((name) => jobs.find((job) => job.name === name))
  if (others.some((job) => !job || isOpen(job))) return 'wait'
  const open = jobs.filter(isOpen)
  return open.length && open.every(isFinding) ? 'stop' : 'wait'
}

async function ask(method, path, within = 20_000) {
  const { GITHUB_REPOSITORY: repo, GH_TOKEN: token } = process.env
  const answer = await fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(within)
  })
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${method} ${path}`)
  return method === 'GET' ? answer.json() : undefined
}

/** What this run needs to know. Nobody's titles are printed, only returned. */
export async function look({ isMain, isPush, isPullRequest, attempt }, call = ask, patience = 60_000) {
  const files = filesOf('HEAD')
  // Someone who starts a run by hand, or starts one again, wants the tests. So does the nightly.
  const isAutomatic = (isPush || isPullRequest) && attempt === '1'
  if (!isMain && !isAutomatic) return { files }
  const end = Date.now() + patience
  let problem
  /** Asks until GitHub fails to answer or this has taken too long, because the tests can start without it. */
  const passIn = async (which) => {
    const inTime = (method, path) => {
      const left = end - Date.now()
      if (left <= 0) throw new Error('It took too long')
      return call(method, path, Math.min(left, 20_000))
    }
    if (problem) return
    try {
      const { artifacts } = await inTime('GET', `artifacts?per_page=100&name=ios-passed-${which}`)
      return await runOf(artifacts, inTime)
    } catch (error) {
      problem = error.message
    }
  }
  const run = await passIn(files)
  if (run) return isAutomatic ? { files, passed: run } : { files }
  const since = isMain && (await mergesSince('HEAD', passIn))
  if (problem) console.log(`::warning::Could not look for earlier passes. ${problem}`)
  if (!since) return { files }
  const known = since.merges.map(describe)
  const rest = since.isComplete ? [] : ['maybe older ones']
  return {
    files,
    names: [...known.map(({ name }) => name), ...rest].join(', '),
    covers: [...known.map(({ name, title }) => `- ${name} ${title}`), ...rest.map((each) => `- ${each}`)].join('\n')
  }
}

/** Stops the older runs that this push takes over from, once its own run is in line for a Mac or testing. */
export async function stopOlder({ before, commit }, call = ask, pause = 30_000) {
  // Only a push whose own run tests the app has all of the others' changes to it, and is there to test them.
  if (!thatCount(git('diff', '--name-only', '--no-renames', before, commit).split('\n')).length)
    return console.log('This changes nothing that the iOS tests read.')
  const isOlder = (sha) => {
    try {
      git('merge-base', '--is-ancestor', sha, commit)
      return sha !== commit
    } catch {
      return false
    }
  }
  const jobsOf = async (run) => (await call('GET', `runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`)).jobs
  const hasEnded = ({ status, conclusion }) => status === 'completed' && conclusion !== 'success'
  const settled = new Set()
  let isReady = false
  for (const end = Date.now() + 20 * 60_000; Date.now() < end; await sleep(pause)) {
    try {
      const { workflow_runs: runs } = await call('GET', 'workflows/native.yml/runs?branch=main&event=push&per_page=100')
      const own = runs.find((run) => run.head_sha === commit)
      if (!own) continue
      if (hasEnded(own)) return console.log('Its own run ended without a pass, so the others go on.')
      if (!isReady) {
        if (own.status === 'completed') return console.log('Its own run tested nothing, so the others go on.')
        isReady = isTesting(await jobsOf(own))
        if (!isReady) continue
      }
      // Someone who starts one again wants its result.
      const older = runs.filter(
        (run) => run.status !== 'completed' && run.run_attempt === 1 && !settled.has(run.id) && isOlder(run.head_sha)
      )
      if (!older.length) return
      for (const run of older) {
        try {
          const todo = whatToDo(await jobsOf(run))
          if (todo === 'wait') continue
          if (todo === 'stop') {
            // The older run is the only one left if this one has ended or failed since.
            const jobs = await jobsOf(own)
            if (hasEnded(await call('GET', `runs/${own.id}`)) || hasGoneWrong(jobs)) return
            // It may have found no Mac since, or be between finding one and starting there.
            if (!isTesting(jobs) && !hasTested(jobs)) continue
            await call('POST', `runs/${run.id}/cancel`)
          }
          settled.add(run.id)
          console.log(`${run.html_url} of ${run.head_sha.slice(0, 7)}: ${todo === 'stop' ? 'stopped' : 'left alone'}`)
        } catch (error) {
          // Another push may have stopped the same one, or it has just ended. The next look tells.
          console.log(error.message)
        }
      }
    } catch (error) {
      console.log(error.message)
    }
  }
}

async function main() {
  const { env } = process
  if (process.argv[2] === 'stop-older') return stopOlder({ before: env.BEFORE, commit: env.GITHUB_SHA })
  const found = await look({
    isMain: env.GITHUB_REF === 'refs/heads/main',
    isPush: env.GITHUB_EVENT_NAME === 'push',
    // Our Mac tests one into another branch by main's ios-app.yml, which can differ from the one among its files.
    isPullRequest: env.GITHUB_EVENT_NAME === 'pull_request' && env.GITHUB_BASE_REF === 'main',
    attempt: env.GITHUB_RUN_ATTEMPT
  })
  if (found.passed) found.passed = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${found.passed}`
  console.log(`Files: ${found.files}. Passed in: ${found.passed ?? 'none that counts here'}`)
  for (const [name, value] of Object.entries(found)) {
    const end = randomUUID()
    appendFileSync(env.GITHUB_OUTPUT, `${name}<<${end}\n${value}\n${end}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
