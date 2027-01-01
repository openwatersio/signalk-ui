import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { changes } from './compare.mjs'
import { follow } from './follow.mjs'
import { testsIn } from './gradle.mjs'
import { together } from './join.mjs'
import { ALL, Log } from './log.mjs'
import Reporter from './playwright.mjs'
import { computer, processes, seconds, Usage } from './usage.mjs'
import { testIn } from './xcode.mjs'

const MB = 1024 ** 2
const KINDS = [
  ['tests', /worker/],
  ['browser', /chrome/]
]
const one = (pid, parent, command, own, { ended = 0, memory = 10 * MB } = {}) => ({
  pid,
  parent,
  id: String(pid),
  own,
  ended,
  memory,
  command
})

afterEach(() => vi.unstubAllEnvs())

it('finds this process, with the time and memory it has used', async () => {
  const found = (await processes()).find(({ pid }) => pid === process.pid)
  expect(found.parent).toBe(process.ppid)
  expect(found.command).toContain('node')
  expect(found.memory).toBeGreaterThan(20 * MB)
  const { user, system } = process.cpuUsage()
  expect(Math.abs(found.own - (user + system) / 1e6)).toBeLessThan(1)
})

it('reads the times that ps writes', () => {
  expect(seconds('0:01.50')).toBe(1.5)
  expect(seconds('61:02.00')).toBe(3662)
  expect(seconds('2-01:00:03')).toBe(2 * 86_400 + 3603)
})

it('counts a process by its command, or as what started it, and leaves out what the tests did not start', () => {
  const usage = new Usage({ kinds: KINDS, root: 1, group: 'tests', otherwise: 'Playwright' })
  usage.add([one(1, 0, 'main', 5), one(9, 0, 'chrome', 50)])
  usage.add([
    one(1, 0, 'main', 6),
    one(2, 1, 'worker', 1),
    one(3, 2, 'chrome', 2),
    one(4, 3, 'tab', 3),
    one(5, 1, 'worker', 7),
    one(9, 0, 'chrome', 90)
  ])
  expect(usage.of()).toEqual({
    cpu: { Playwright: 1, tests: 8, browser: 5 },
    memory: { Playwright: 10 * MB, tests: 20 * MB, browser: 20 * MB }
  })
  expect(usage.of(2).cpu).toEqual({ tests: 1, browser: 5 })
  expect(usage.groups).toEqual([2, 5])
})

it('counts the time of a process that ended once, even when its parent reports it late', () => {
  const usage = new Usage({ kinds: KINDS })
  usage.add([one(1, 0, 'chrome', 0)])
  usage.add([one(1, 0, 'chrome', 1), one(2, 1, 'tab', 4)])
  // The tab used another half second before it ended, which only its parent knows.
  usage.add([one(1, 0, 'chrome', 1)])
  usage.add([one(1, 0, 'chrome', 1, { ended: 4.5 })])
  expect(usage.of().cpu).toEqual({ browser: 5.5 })
  // And one that nothing saw while it ran.
  usage.add([one(1, 0, 'chrome', 1, { ended: 6.5 })])
  expect(usage.of().cpu).toEqual({ browser: 7.5 })
})

it('counts the time of processes that ended together once', () => {
  const usage = new Usage({ kinds: KINDS })
  usage.add([one(1, 0, 'chrome', 0)])
  usage.add([one(1, 0, 'chrome', 0), one(2, 1, 'sh', 1), one(3, 2, 'npm', 4)])
  usage.add([one(1, 0, 'chrome', 0, { ended: 5 })])
  expect(usage.of().cpu).toEqual({ browser: 5 })
})

it('counts what another process used after one outlived its parent', () => {
  const usage = new Usage({ kinds: KINDS, root: 1, otherwise: 'main' })
  usage.add([one(1, 0, 'main', 0)])
  usage.add([one(1, 0, 'main', 0), one(2, 1, 'worker', 1), one(3, 2, 'chrome', 9)])
  usage.add([one(1, 0, 'main', 0, { ended: 1 }), one(3, 0, 'chrome', 9)])
  usage.add([one(1, 0, 'main', 0, { ended: 6 }), one(3, 0, 'chrome', 9)])
  expect(usage.of().cpu).toEqual({ main: 5, tests: 1, browser: 9 })
})

it('leaves out the memory of a copy that is starting, and keeps the kind of a process that is ending', () => {
  const usage = new Usage({ kinds: KINDS, otherwise: 'main' })
  usage.add([one(1, 0, 'node', 0)])
  usage.add([one(1, 0, 'node', 0), one(2, 1, 'node', 0), one(3, 1, '(node)', 0), one(4, 1, 'worker', 0)])
  expect(usage.of().memory).toEqual({ main: 10 * MB, tests: 10 * MB })
  usage.add([one(1, 0, 'node', 0), one(4, 1, '(node)', 2)])
  expect(usage.of()).toEqual({ cpu: { main: 0, tests: 2 }, memory: { main: 10 * MB, tests: 10 * MB } })
})

it('leaves out what a browser test typed or opened', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'test-logs-'))
  const before = process.cwd()
  process.chdir(folder)
  try {
    const reporter = new Reporter()
    reporter.onBegin({ workers: 1 })
    const step = (category, title) => ({ category, title, duration: 1, steps: [] })
    reporter.onTestEnd(
      { titlePath: () => ['', 'tablet', 'a.spec.ts', 'signs in'], location: { file: 'a.spec.ts', line: 1 } },
      {
        status: 'passed',
        duration: 5,
        startTime: new Date(),
        annotations: [],
        steps: [
          step('pw:api', 'Fill "crew-password"'),
          step('pw:api', 'Navigate to "/?token=x"'),
          step('expect', 'Expect "toBe"')
        ]
      }
    )
    await reporter.onEnd({ status: 'passed' })
  } finally {
    process.chdir(before)
  }
  const [test] = readFileSync(path.join(folder, 'test-logs/browser/tests.jsonl'), 'utf8')
    .split('\n')
    .map((line) => line && JSON.parse(line))
  expect(test.steps.map(({ title }) => title)).toEqual(['Fill', 'Navigate to', 'Expect "toBe"'])
})

it('leaves a log and a summary when the run failed before its first test', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'test-logs-'))
  const before = process.cwd()
  process.chdir(folder)
  try {
    await new Reporter({ summary: 'summary.md' }).onEnd({ status: 'timedout' })
  } finally {
    process.chdir(before)
  }
  expect(JSON.parse(readFileSync(path.join(folder, 'test-logs/browser/run.json'), 'utf8'))).toMatchObject({
    result: 'timedout',
    tests: 0
  })
  expect(readFileSync(path.join(folder, 'summary.md'), 'utf8')).toContain('### Browser tests: timedout')
})

it('writes a line for each test and each second, with nothing about what ran', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'test-logs-'))
  const before = process.cwd()
  process.chdir(folder)
  try {
    const log = new Log('unit', { kinds: [], root: process.pid, otherwise: 'tests' })
    log.start({ workers: 1 })
    await log.look()
    const began = new Date()
    const until = Date.now() + 300
    while (Date.now() < until);
    log.test({ title: 'a | b', result: 'passed', seconds: 0.3, steps: [] }, began)
    log.test({ title: 'alone', result: 'passed', seconds: 0.3 }, began, ALL)
    await log.end('passed', 'Unit tests', path.join(folder, 'summary.md'))
  } finally {
    process.chdir(before)
  }
  const read = (file) => readFileSync(path.join(folder, file), 'utf8')
  const lines = (file) => read(file).trimEnd().split('\n').map(JSON.parse)
  expect(JSON.parse(read('test-logs/unit/run.json'))).toMatchObject({ result: 'passed', tests: 2, workers: 1 })
  const [first, alone] = lines('test-logs/unit/tests.jsonl')
  expect(first).toEqual({ title: 'a | b', result: 'passed', seconds: 0.3, start: first.start, steps: [] })
  expect(alone.cpu.tests).toBeGreaterThan(0.1)
  expect(alone.memory).toBeGreaterThan(100)
  const resources = lines('test-logs/unit/resources.jsonl')
  expect(Object.keys(resources[0])).toEqual(['time', 'cpu', 'memory', 'machine'])
  expect(resources.at(-1).cpu.tests).toBeGreaterThan(0.1)
  expect(read('summary.md')).toContain('| a &#124; b | 0.3s |')
})

it('reads the tests in a report from Gradle', () => {
  const report = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="io.a.SidesTest" tests="3" timestamp="2026-12-26T22:03:02.000Z" hostname="secret" time="4">
  <testcase name="is &quot;a&quot; &lt; b" classname="io.a.SidesTest" time="1.5"/>
  <testcase name="breaks" classname="io.a.SidesTest" time="2"><failure message="no">at io.a</failure></testcase>
  <testcase name="waits" classname="io.a.SidesTest" time="0"><skipped/></testcase>
  <system-out><![CDATA[<testcase name="printed" classname="x" time="9"/>]]></system-out>
</testsuite>`
  expect(testsIn(report)).toEqual([
    {
      test: { title: 'SidesTest › is "a" < b', result: 'passed', seconds: 1.5 },
      start: new Date('2026-12-26T22:03:02.000Z')
    },
    {
      test: { title: 'SidesTest › breaks', result: 'failed', seconds: 2 },
      start: new Date('2026-12-26T22:03:03.500Z')
    },
    { test: { title: 'SidesTest › waits', result: 'skipped', seconds: 0 }, start: new Date('2026-12-26T22:03:05.500Z') }
  ])
})

it('joins what the machines that shared a run did', () => {
  const part = (began, result, seconds, processor, cpu, machine) => ({
    began,
    result,
    seconds,
    tests: 5,
    machine: { processor },
    cpu,
    peakMemory: { machine }
  })
  const first = part('10:02', 'passed', 60, 'Intel', { browser: 5 }, 300)
  const second = part('10:00', 'failed', 90, 'AMD', { browser: 7, tests: 1 }, 200)
  expect(together([first, second])).toEqual({
    began: '10:00',
    parts: 2,
    result: 'failed',
    seconds: 90,
    tests: 10,
    machine: { processor: 'Intel, AMD' },
    cpu: { browser: 12, tests: 1 },
    peakMemory: { machine: 300 }
  })
})

it('calls a run unfinished when a part of it left no log, or was stopped', () => {
  const machine = { processor: 'AMD' }
  const passed = { began: '10:00', result: 'passed', seconds: 60, tests: 5, machine }
  expect(together([passed, passed])).toMatchObject({ result: 'passed', seconds: 60 })
  expect(together([passed, undefined])).toMatchObject({ result: 'unfinished', seconds: undefined, tests: 5 })
  expect(together([{ began: '10:01', result: 'unfinished', machine }, passed])).toMatchObject({
    result: 'unfinished',
    seconds: undefined,
    cpu: undefined
  })
  const failed = { ...passed, result: 'failed' }
  expect(together([passed, failed, { ...passed, result: 'timedout' }]).result).toBe('timedout')
  expect(together([undefined, undefined])).toBeUndefined()
})

it('reads the tests that xcodebuild says have ended', () => {
  const line = (rest) => `Test Case '-[SignalKUITests.AppTests testTwoBoats]' ${rest}`
  expect(testIn(line('passed (30.212 seconds).'))).toEqual({
    title: 'testTwoBoats',
    file: 'AppTests',
    result: 'passed',
    seconds: 30.212
  })
  expect(testIn(line('failed (2.000 seconds).'))).toMatchObject({ result: 'failed' })
  expect(testIn(line('started.'))).toBeUndefined()
  expect(testIn("Test Suite 'AppTests' passed at 2026-12-27 12:40:35.028.")).toBeUndefined()
})

it('passes on how a command ended, and each line it wrote', async () => {
  const lines = []
  const node = (code, onLine) => follow(process.execPath, ['-e', code], { minutes: 1, onLine })
  expect(await node('console.log("a\\nb")', (line) => lines.push(line))).toEqual({ code: 0, result: 'passed' })
  expect(lines).toEqual(['a', 'b'])
  expect(await node('process.exit(3)')).toEqual({ code: 3, result: 'failed' })
  expect(await follow('./no-such-command', [], { minutes: 1 })).toEqual({ code: 1, result: 'failed' })
})

it('stops a command that takes too long, and ends even when what it started keeps its output open', () => {
  const pid = path.join(mkdtempSync(path.join(tmpdir(), 'test-logs-')), 'pid')
  const inner = `const { pid } = require('node:child_process').spawn('sleep', ['30'], { stdio: ['ignore', 'inherit', 'ignore'] })
    require('node:fs').writeFileSync(${JSON.stringify(pid)}, String(pid)); setInterval(() => {}, 1000)`
  const outer = `import { follow } from './scripts/test-logs/follow.mjs'
    const { result } = await follow(process.execPath, ['-e', ${JSON.stringify(inner)}], { minutes: 0.5 / 60, onLine() {} })
    console.error(result)`
  const began = Date.now()
  const env = { ...process.env, CI: 'true' }
  // The one that stays has the output of this one too, so only the time and the errors are looked at.
  const { stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', outer], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
    timeout: 14_000
  })
  const took = Date.now() - began
  // Fails if it has ended, and then it didn't keep the output open.
  process.kill(Number(readFileSync(pid, 'utf8')))
  expect(stderr).toBe('timedout\n')
  expect(took).toBeLessThan(12_000)
}, 15_000)

it('leaves out what a machine is when told to', () => {
  vi.stubEnv('TEST_LOGS_MACHINE', 'one of ours')
  expect(computer()).toEqual({ processor: 'one of ours' })
})

it('finds the tests that became slower by more than a slow machine explains', () => {
  const run = (times) => ({
    tests: Object.entries(times).map(([title, seconds]) => ({ title, seconds, result: 'passed' }))
  })
  const names = Array.from({ length: 20 }, (_, index) => `t${index}`)
  const usual = Object.fromEntries(names.map((name) => [name, 4]))
  const twice = Object.fromEntries(names.map((name) => [name, 8]))
  expect(changes(run(twice), [run(usual), run(usual)])).toMatchObject({ ratio: 2, slower: [], faster: [] })
  const { slower, faster, added } = changes(run({ ...usual, t3: 12, t4: 1, extra: 2 }), [run(usual)])
  expect(slower.map(({ name }) => name)).toEqual(['t3'])
  expect(faster.map(({ name }) => name)).toEqual(['t4'])
  expect(added).toEqual([{ name: 'extra', seconds: 2 }])
  expect(changes(run({ a: 3 }), [run({ a: 0 })])).toBeUndefined()
  expect(changes(run({}), [run(usual)])).toBeUndefined()
})
