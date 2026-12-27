// Compares the test logs that CI keeps for 90 days.
//
//   npm run test:compare                          the browser tests of the last 10 runs on main
//   npm run test:compare -- android --runs 30     the Android tests of the last 30
//   npm run test:compare -- --branch my-change    a branch's last run, against main's
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { duration } from './log.mjs'
import { sum } from './usage.mjs'

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1024 ** 3 })
const median = (numbers) => {
  const sorted = numbers.toSorted((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}
const nameOf = ({ project, file, title }) => [project, file, title].filter(Boolean).join(' › ')

/** The seconds each test took that passed, by name. Its last try counts. */
const times = ({ tests }) =>
  new Map(tests.filter(({ result }) => result === 'passed').map((test) => [nameOf(test), test.seconds]))

/**
 * The tests whose time changed the most between the earlier runs and the last one. GitHub's machines differ, so a test
 * counts when it changed more than the run as a whole.
 */
export function changes(last, earlier) {
  const now = times(last)
  const before = new Map()
  for (const run of earlier)
    for (const [name, seconds] of times(run)) before.set(name, [...(before.get(name) ?? []), seconds])
  const both = [...now]
    .filter(([name]) => before.has(name))
    .map(([name, seconds]) => ({ name, seconds, usual: median(before.get(name)) }))
  const usually = sum(both.map(({ usual }) => usual))
  if (!usually) return undefined
  const ratio = sum(both.map(({ seconds }) => seconds)) / usually
  const changed = both
    .map((test) => ({ ...test, more: test.seconds - test.usual * ratio }))
    .filter(({ more, seconds, usual }) => Math.abs(more) > 1 && Math.abs(more) > Math.min(seconds, usual * ratio) / 2)
  return {
    ratio,
    slower: changed.filter(({ more }) => more > 0).toSorted((a, b) => b.more - a.more),
    faster: changed.filter(({ more }) => more < 0).toSorted((a, b) => a.more - b.more),
    added: [...now].filter(([name]) => !before.has(name)).map(([name, seconds]) => ({ name, seconds }))
  }
}

/** The logs of a suite's last runs on a branch, newest first. */
function runs(suite, branch, count) {
  const found = []
  for (let page = 1; found.length < count && page <= 20; page++) {
    const { artifacts } = JSON.parse(
      gh('api', `repos/{owner}/{repo}/actions/artifacts?name=test-logs-${suite}&per_page=100&page=${page}`)
    )
    const own = ({ expired, workflow_run: run }) =>
      !expired && run.head_branch === branch && run.head_repository_id === run.repository_id
    found.push(...artifacts.filter(own))
    if (artifacts.length < 100) break
  }
  return found.slice(0, count).map(({ id, workflow_run: run }) => {
    const folder = `test-logs/runs/${id}`
    if (!existsSync(folder)) {
      const partial = `${folder}.partial`
      rmSync(partial, { recursive: true, force: true })
      mkdirSync(partial, { recursive: true })
      gh('run', 'download', String(run.id), '--name', `test-logs-${suite}`, '--dir', partial)
      renameSync(partial, folder)
    }
    const lines = existsSync(`${folder}/tests.jsonl`) ? readFileSync(`${folder}/tests.jsonl`, 'utf8') : ''
    return {
      ...JSON.parse(readFileSync(`${folder}/run.json`, 'utf8')),
      id: run.id,
      // The log has the commit that was tested, which for a pull request is its merge into main.
      head: run.head_sha,
      tests: lines
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    }
  })
}

const list = (title, tests, line) => {
  if (!tests.length) return
  console.log(`\n${title}`)
  for (const test of tests.slice(0, 15)) console.log(`  ${line(test)}  ${test.name}`)
  if (tests.length > 15) console.log(`  and ${tests.length - 15} more`)
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { branch: { type: 'string', default: 'main' }, runs: { type: 'string', default: '10' } }
  })
  const [suite = 'browser'] = positionals
  const count = Number(values.runs)
  const onMain = runs(suite, 'main', count)
  const own = values.branch === 'main' ? onMain : runs(suite, values.branch, 1)
  if (!own.length) return console.log(`No run on ${values.branch} has logs of the ${suite} tests.`)
  const compared = own === onMain ? onMain : [...own, ...onMain]
  console.table(
    compared.map((run) => ({
      Began: run.began.slice(0, 16).replace('T', ' '),
      Commit: run.head.slice(0, 8),
      Run: run.id,
      Result: run.result,
      Took: run.seconds ? duration(run.seconds) : '',
      Tests: run.tests.length,
      'Test time': duration(sum(run.tests.map(({ seconds }) => seconds))),
      'Processor time': run.cpu ? duration(sum(run.cpu)) : '',
      'Most memory': run.peakMemory ? `${run.peakMemory.machine} MB` : '',
      Processor: run.machine.processor
    }))
  )
  const [last, ...others] = compared
  const earlier = others.filter(({ result }) => result === 'passed')
  if (!earlier.length) return console.log('There is no earlier run that passed to compare the first one with.')
  const found = changes(last, earlier)
  if (!found) return console.log('The first run passed no test that the others have a time for.')
  const { ratio, slower, faster, added } = found
  console.log(
    `The first run's tests took ${ratio.toFixed(2)} times what they usually take in the ${earlier.length} others that passed.`
  )
  const both = ({ usual, seconds }) => `${duration(usual)} → ${duration(seconds)}`
  list('Slower than that explains:', slower, both)
  list('Faster than that explains:', faster, both)
  list('New:', added, ({ seconds }) => duration(seconds))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
