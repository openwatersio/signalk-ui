// Runs xcodebuild and writes the logs of the iPhone tests it ran. See log.mjs.
//
//   node scripts/test-logs/xcode.mjs test -project ios/SignalK.xcodeproj -scheme SignalK ...
import { fileURLToPath } from 'node:url'
import { follow } from './follow.mjs'
import { ALL, Log } from './log.mjs'

/** The simulator isn't started by the command, so everything on the machine is measured. */
const KINDS = [
  ['tests', /SignalKUITests-Runner/],
  ['app', /\/Containers\/Bundle\/Application\/[^/]+\/Signal ?K\.app\//],
  // A page in the app is drawn by processes of the system's own.
  ['web pages', /com\.apple\.WebKit/],
  ['simulator', /launchd_sim|CoreSimulator|SimulatorKit|\/RuntimeRoot\//],
  ['Signal K', /scripts\/server\.mjs|signalk-server/],
  ['Xcode', /xcodebuild|\/Xcode[^/]*\.app\//]
]

/** The test that a line of xcodebuild's says has ended. They run one after another. */
export function testIn(line) {
  const [, file, title, result, seconds] =
    line.match(/^Test Case '-\[\w+\.(\w+) (\w+)\]' (passed|failed|skipped) \((\d+\.\d+) seconds\)/) ?? []
  return title && { title, file, result, seconds: Number(seconds) }
}

async function run(args) {
  const log = new Log('ios', { kinds: KINDS })
  log.start()
  const onLine = (line) => {
    const test = testIn(line)
    if (test) log.test(test, new Date(Date.now() - test.seconds * 1000), ALL)
  }
  const { code, result } = await follow('xcodebuild', args, { minutes: 45, onLine })
  await log.end(result, 'iPhone tests and build')
  process.exitCode = code
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run(process.argv.slice(2))
