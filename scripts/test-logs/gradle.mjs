// Runs Gradle and writes the logs of the Android tests it ran. See log.mjs.
//
//   node scripts/test-logs/gradle.mjs :core:test ...
import { spawn } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Log } from './log.mjs'

/** Gradle works in a process that outlives the command, so everything on the machine is measured. */
const KINDS = [
  ['tests', /Gradle Test Executor/],
  ['Gradle', /GradleDaemon|GradleWrapperMain|gradle-wrapper\.jar/]
]
/** Below the job's limit in CI, so a build that hangs still leaves its logs. In minutes. */
const LIMIT = 20
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const text = (escaped) =>
  escaped.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, decimal, hex, name) =>
    name ? (NAMES[name] ?? '') : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16))
  )
const attributes = (tag) =>
  Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, text(value)]))

/** The tests in one of Gradle's reports. It only says when the first one began, and they run one after another. */
export function testsIn(xml) {
  // What a test printed can look like anything.
  const report = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  const suite = attributes(report.match(/<testsuite\s[^>]*>/)?.[0] ?? '')
  let began = Date.parse(suite.timestamp)
  return [...report.matchAll(/<testcase\s((?:"[^"]*"|[^">])*?)(\/>|>([\s\S]*?)<\/testcase>)/g)].map(
    ([, tag, , inside = '']) => {
      const { name, classname, time } = attributes(tag)
      const result = /<(failure|error)\b/.test(inside) ? 'failed' : /<skipped\b/.test(inside) ? 'skipped' : 'passed'
      const test = { title: `${classname.split('.').at(-1)} › ${name}`, result, seconds: Number(time) }
      const start = new Date(began)
      began += test.seconds * 1000
      return { test, start }
    }
  )
}

async function run(tasks) {
  const android = fileURLToPath(new URL('../../android', import.meta.url))
  process.chdir(path.dirname(android))
  const began = Date.now()
  const log = new Log('android', { kinds: KINDS })
  log.start()
  const gradle = spawn('./gradlew', tasks, { cwd: android, stdio: 'inherit' })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => gradle.kill(signal))
  let isLate = false
  const limit = process.env.CI && setTimeout(() => (isLate = gradle.kill('SIGKILL')), LIMIT * 60_000)
  const code = await new Promise((resolve) =>
    gradle.once('exit', resolve).once('error', (error) => {
      console.error(error.message)
      resolve(1)
    })
  )
  clearTimeout(limit)
  for (const report of globSync('android/*/build/test-results/*/TEST-*.xml').toSorted())
    for (const { test, start } of testsIn(readFileSync(report, 'utf8'))) {
      // Gradle keeps the reports of tests it had no reason to run again.
      if (!(start.getTime() >= began)) continue
      log.test({ ...test, file: report.split(path.sep)[1] }, start)
    }
  const result = code === 0 ? 'passed' : isLate ? 'timedout' : 'failed'
  await log.end(result, 'Android tests and build', process.env.GITHUB_STEP_SUMMARY)
  process.exitCode = code ?? 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run(process.argv.slice(2))
