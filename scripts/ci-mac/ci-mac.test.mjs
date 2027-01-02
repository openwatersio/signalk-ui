import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkNetwork,
  DEFAULTS,
  describeGroup,
  GitHub,
  groupMemory,
  hasFailed,
  isOurs,
  isAsking,
  isPromised,
  labelFor,
  Line,
  noRoom,
  readTop,
  softnetArguments,
  totalMB,
  WORK
} from './ci-mac.mjs'

afterEach(() => vi.unstubAllGlobals())

const repo = 'openwatersio/signalk-ui'
const push = {
  id: 51,
  run_attempt: 2,
  head_branch: 'main',
  head_repository: { full_name: repo },
  event: 'push',
  path: '.github/workflows/native.yml'
}

describe('isOurs', () => {
  it('takes what main runs', () => {
    expect(isOurs(push, repo)).toBe(true)
    expect(isOurs({ ...push, event: 'schedule', path: '.github/workflows/nightly.yml' }, repo)).toBe(true)
  })

  it('takes a pull request that a person has here', () => {
    const own = { ...push, event: 'pull_request', head_branch: 'units', actor: { type: 'User' } }
    expect(isOurs(own, repo)).toBe(true)
    expect(isOurs({ ...own, actor: { type: 'Bot' } }, repo)).toBe(false)
    expect(isOurs({ ...own, head_repository: { full_name: 'someone/signalk-ui' } }, repo)).toBe(false)
    expect(isOurs({ ...own, head_repository: null }, repo)).toBe(false)
    expect(isOurs({ ...own, path: '.github/workflows/nightly.yml' }, repo)).toBe(false)
  })

  it('leaves everything else alone', () => {
    expect(isOurs({ ...push, event: 'pull_request' }, repo)).toBe(false)
    expect(isOurs({ ...push, head_branch: 'units' }, repo)).toBe(false)
    expect(isOurs({ ...push, head_repository: { full_name: 'someone/signalk-ui' } }, repo)).toBe(false)
    expect(isOurs({ ...push, head_repository: null }, repo)).toBe(false)
    expect(isOurs({ ...push, path: '.github/workflows/new.yml' }, repo)).toBe(false)
  })
})

describe('what a run needs', () => {
  it('asks for a Mac, in either workflow', () => {
    expect(isAsking([{ name: 'Find a Mac', status: 'in_progress' }])).toBe(true)
    expect(isAsking([{ name: 'Test iOS / Find a Mac', status: 'queued' }])).toBe(true)
    expect(isAsking([{ name: 'Find a Mac', status: 'completed' }])).toBe(false)
    // It waits for its turn to ask, and would not hear an answer.
    expect(isAsking([{ name: 'Find a Mac', status: 'pending' }])).toBe(false)
    expect(isAsking([{ name: 'Check pins', status: 'in_progress' }])).toBe(false)
  })

  it('tells an upload from a test', () => {
    const asks = [{ name: 'Find a Mac to upload', status: 'in_progress' }]
    const waits = [{ name: 'Upload on our Mac / Upload', status: 'queued' }]
    expect([isAsking(asks, 'upload'), isAsking(asks)]).toEqual([true, false])
    expect([isPromised(waits, 'upload'), isPromised(waits)]).toEqual([true, false])
    expect(isAsking([{ name: 'Test iOS / Find a Mac', status: 'queued' }], 'upload')).toBe(false)
  })

  it('tells a second try from the first', () => {
    const asks = [{ name: 'Test iOS / Find a Mac again', status: 'in_progress' }]
    const waits = [{ name: 'Test iOS / iOS app again on our Mac / Test', status: 'queued' }]
    const works = Object.keys(WORK)
    expect(works.filter((work) => isAsking(asks, work))).toEqual(['again'])
    expect(works.filter((work) => isPromised(waits, work))).toEqual(['again'])
  })

  it('still needs the Mac it was promised', () => {
    expect(isPromised([{ name: 'Test iOS / iOS app on our Mac / Test', status: 'queued' }])).toBe(true)
    expect(isPromised([{ name: 'iOS app on our Mac / Test', status: 'in_progress' }])).toBe(false)
    expect(isPromised([{ name: 'iOS app / Test', status: 'queued' }])).toBe(false)
  })
})

it('knows a step that failed from one that was cut short', () => {
  const job = (name, ...steps) => [{ name, steps: steps.map((conclusion) => ({ conclusion })) }]
  expect(hasFailed(job('Test iOS / iOS app on our Mac / Test', 'success', 'cancelled', null))).toBe(false)
  expect(hasFailed(job('Test iOS / iOS app on our Mac / Test', 'success', 'failure', null))).toBe(true)
  expect(hasFailed(job('Android', 'failure'))).toBe(false)
  expect(hasFailed([{ name: 'iOS app on our Mac' }])).toBe(false)
})

describe('readTop', () => {
  const top = 'Processes: 700 total\n2026/12/23 14:03:21\n\nPID    MEM\n'

  it('adds up every process', () => {
    const processes = readTop(top + '0      512M\n14*    1G+\n15     2048K-\n16     0B\n')
    expect(processes[1]).toEqual({ pid: 14, mb: 1024 })
    expect(totalMB(processes)).toBe(1538)
  })

  it('refuses a list it can read only in part', () => {
    expect(() => readTop('Processes: 700 total')).toThrow()
    expect(() => readTop(top)).toThrow()
    expect(() => readTop(top + '14     1G\n15     N/A\n')).toThrow()
  })
})

describe('what uses the memory', () => {
  const ps = `  20    20 /bin/zsh
  21    20 /usr/bin/java
  30    30 /Applications/Some App.app/Contents/MacOS/Some App`
  const processes = [
    { pid: 20, mb: 10 },
    { pid: 21, mb: 2000 },
    { pid: 30, mb: 700.4 },
    { pid: 40, mb: 900 }
  ]

  it('adds up what one command started, named after the largest', () => {
    const groups = groupMemory(processes, ps)
    expect(groups.map(({ name, mb }) => [name, mb])).toEqual([
      ['java', 2010],
      ['process 40', 900],
      ['Some App', 700.4]
    ])
    expect(groups[0]).toMatchObject({ group: 20, pid: 21, count: 2 })
  })

  it('keeps apart a process it knows nothing about and the group with its number', () => {
    const groups = groupMemory([...processes, { pid: 0, mb: 5 }], '21 20 /usr/bin/java')
    expect(groups.map(({ name, mb }) => [name, mb])).toEqual([
      ['java', 2000],
      ['process 40', 900],
      ['process 30', 700.4],
      ['process 20', 10],
      ['kernel_task', 5]
    ])
  })

  it('counts simulators as one, although each of their processes has a group of its own', () => {
    const paths = [
      'launchd_sim',
      '(launchd_sim)',
      '/var/run/mnt/com.apple.iPhoneOS.SimulatorRuntime-v24/RuntimeRoot/usr/libexec/locationd',
      '/Users/me/Library/Developer/CoreSimulator/Devices/9B63/data/Containers/Bundle/Application/1/Signal K.app/Signal K',
      '/usr/libexec/locationd',
      '/Users/me/SimulatorRuntimeTools/collector'
    ]
    const groups = groupMemory(
      paths.map((_, index) => ({ pid: index + 1, mb: 100 })),
      paths.map((path, index) => `${index + 1} ${index + 1} ${path}`).join('\n')
    )
    expect(groups.map(({ name, mb, count }) => [name, mb, count])).toEqual([
      ['simulators', 400, 4],
      ['locationd', 100, 1],
      ['collector', 100, 1]
    ])
  })

  it('shows what grew, and where it runs', () => {
    const [java, , app] = groupMemory(processes, ps)
    const before = groupMemory([{ pid: 20, mb: 10 }], ps)
    expect(describeGroup(java, before, '/code/boat')).toBe(
      'java 2010 MB (10 MB at the start, 2 processes, in /code/boat)'
    )
    expect(describeGroup(app, before, '/')).toBe('Some App 700 MB (0 MB at the start)')
    expect(describeGroup(app, undefined, '/')).toBe('Some App 700 MB (unknown at the start)')
  })
})

describe('noRoom', () => {
  const most = DEFAULTS.limitMB - DEFAULTS.copyMB - DEFAULTS.spareMB

  it('needs memory and disk', () => {
    expect(noRoom({ usedMB: most, freeGB: 500 }, DEFAULTS)).toBeUndefined()
    expect(noRoom({ usedMB: most + 1, freeGB: 500 }, DEFAULTS)).toContain('memory')
    expect(noRoom({ usedMB: 1000, freeGB: 5 }, DEFAULTS)).toContain('disk')
    expect(noRoom({ usedMB: 1000, freeGB: NaN }, DEFAULTS)).toContain('disk')
  })
})

describe('checkNetwork', () => {
  const home = ['192.168.1.1', '192.168.1.20', '192.168.64.1']
  const answers = async (_, port) => port === 22
  const onlyInternet = (internet) => (internet ? 0 : 1)
  /** A virtual Mac whose attempts end with what `nc` gives, or say nothing. */
  const copy = (nc) => ({
    async exec(command, { onLine }) {
      if (command.startsWith('route')) return onLine('192.168.64.1')
      const code = nc(command.includes('api.github.com'))
      if (code !== undefined) onLine(`nc ended with ${code}`)
      return code === undefined ? 1 : 0
    }
  })

  it('is safe when only the internet can be reached', async () => {
    expect(
      (
        await checkNetwork(
          copy((internet) => (internet ? 0 : 1)),
          home,
          answers
        )
      ).safe
    ).toBe(true)
  })

  it('is not when something here can be, or nothing at all', async () => {
    expect(
      (
        await checkNetwork(
          copy(() => 0),
          home,
          answers
        )
      ).safe
    ).toBe(false)
    expect(
      (
        await checkNetwork(
          copy(() => 1),
          home,
          answers
        )
      ).safe
    ).toBe(false)
  })

  it('is not when too little answered to prove it', async () => {
    const onlyGateway = async (host) => host === '192.168.64.1'
    expect((await checkNetwork(copy(onlyInternet), home, async () => false)).safe).toBe(false)
    expect((await checkNetwork(copy(onlyInternet), home, onlyGateway)).safe).toBe(false)
  })

  it('does not take a broken attempt for a blocked one', async () => {
    await expect(
      checkNetwork(
        copy((internet) => (internet ? 0 : 127)),
        home,
        answers
      )
    ).rejects.toThrow('Could not try')
    await expect(
      checkNetwork(
        copy((internet) => (internet ? 0 : undefined)),
        home,
        answers
      )
    ).rejects.toThrow('Could not try')
  })
})

describe('waiting', () => {
  const waiting = async (job, tried, more = [], stopped = []) => {
    const older = { ...push, id: 40 }
    const strangers = { ...push, id: 30, event: 'pull_request' }
    vi.stubGlobal('fetch', async (url) => {
      if (url.includes('/jobs?')) return Response.json({ jobs: [job, ...(url.includes('/51/') ? more : [])] })
      return Response.json({ workflow_runs: url.endsWith('=queued') ? [older] : [push, strangers] })
    })
    return (await new GitHub(DEFAULTS, 'token').waiting(new Map(tried), new Map(stopped))).map((one) => one.label)
  }
  const asking = { name: 'Find a Mac', status: 'in_progress' }
  const promised = { name: 'iOS app on our Mac / Test', status: 'queued' }

  it('takes the oldest first, and one that only asks once', async () => {
    expect(await waiting(asking)).toEqual(['ci-mac-40-2', 'ci-mac-51-2'])
    expect(await waiting(asking, [['ci-mac-40-2', 1]])).toEqual(['ci-mac-51-2'])
    expect(await waiting({ ...asking, status: 'completed' })).toEqual([])
  })

  it('keeps a run in line when it had to stop before saying that it was ready', async () => {
    const stopped = [['ci-mac-40-2', false]]
    expect(await waiting(asking, [['ci-mac-40-2', 1]], [], stopped)).toEqual(['ci-mac-40-2', 'ci-mac-51-2'])
    expect(await waiting(asking, [['ci-mac-40-2', 2]], [], stopped)).toEqual(['ci-mac-51-2'])
  })

  it('gives a second try to a job it stopped itself', async () => {
    const again = { name: 'Find a Mac again', status: 'in_progress' }
    const first = (conclusion) => ({ name: 'iOS app on our Mac / Test', status: 'completed', steps: [{ conclusion }] })
    const tried = [['ci-mac-51-2', 1]]
    const stopped = [['ci-mac-51-2', true]]
    expect(await waiting(again, tried, [first('cancelled')], stopped)).toEqual(['ci-mac-51-2-again'])
    // Stopped before the job began, so what ran it was another Mac.
    expect(await waiting(again, tried, [first('cancelled')], [['ci-mac-51-2', false]])).toEqual([])
    // It ran out of time, or a test had failed by then.
    expect(await waiting(again, tried, [first('cancelled')])).toEqual([])
    expect(await waiting(again, tried, [first('failure')], stopped)).toEqual([])
    // One that was promised a Mac waits a day for it, whatever this program remembers.
    const promisedAgain = { name: 'iOS app again on our Mac / Test', status: 'queued' }
    expect(await waiting(again, tried, [promisedAgain])).toEqual(['ci-mac-51-2-again'])
  })

  it('takes an upload before older tests', async () => {
    const upload = { name: 'Find a Mac to upload', status: 'in_progress' }
    expect((await waiting(asking, [], [upload]))[0]).toBe('ci-mac-51-2-upload')
  })

  it('tries one that was promised a Mac three times', async () => {
    expect((await waiting(promised, [['ci-mac-40-2', 2]]))[0]).toBe('ci-mac-40-2')
    expect((await waiting(promised, [['ci-mac-40-2', 3]]))[0]).toBe('ci-mac-51-2')
  })
})

it('tells each run in line every three minutes', async () => {
  const said = []
  const line = new Line({ inLine: async (one) => said.push(one.label) })
  const waiting = ['a', 'b'].map((label) => ({ label }))
  await line.update(waiting, 'a', 1e9)
  await line.update(waiting, 'a', 1e9 + 60_000)
  expect(said).toEqual(['b'])
  await line.update(waiting, undefined, 1e9 + 3 * 60_000)
  expect(said).toEqual(['b', 'a', 'b'])
})

describe('find.sh', () => {
  /** Each answer is the list of statuses that GitHub gives next, newest first. The last one repeats. */
  const find = (answers, env = {}) => {
    const folder = mkdtempSync(join(tmpdir(), 'find-'))
    try {
      answers.forEach((answer, index) => writeFileSync(join(folder, `${index}`), answer.join('\n')))
      const gh = `#!/bin/bash
cd '${folder}'; n=$(cat n 2>/dev/null || echo 0); echo $((n + 1)) > n
[ -f "$n" ] || n=${answers.length - 1}
grep -qx refused "$n" && exit 1
cat "$n"`
      writeFileSync(join(folder, 'gh'), gh)
      chmodSync(join(folder, 'gh'), 0o755)
      return execFileSync('scripts/ci-mac/find.sh', {
        encoding: 'utf8',
        env: {
          PATH: `${folder}:${process.env.PATH}`,
          GITHUB_REPOSITORY: repo,
          GITHUB_OUTPUT: join(folder, 'output'),
          COMMIT: 'abc',
          LABEL: 'ci-mac-5-1',
          PAUSE: '0.1',
          ANSWER: '10',
          LINE: '60',
          SILENCE: '10',
          ...env
        }
      })
    } finally {
      rmSync(folder, { recursive: true })
    }
  }

  const line = (id) => [`ci-mac-5-1-line ${id}`]

  it('gives the label of a Mac that is ready, before or after waiting in line', () => {
    expect(find([[], ['ci-mac-5-1 9']])).toContain('label=ci-mac-5-1\n')
    expect(find([line(1), line(1), ['ci-mac-5-1 9', ...line(1)]])).toContain('label=ci-mac-5-1\n')
  }, 20_000)

  it('goes on waiting while the Mac says so', () => {
    // A new word every second for five seconds, where three without one would be too long.
    const again = [1, 2, 3, 4, 5].flatMap((id) => [line(id), line(id)])
    expect(find([...again, ['ci-mac-5-1 9']], { PAUSE: '0.5', SILENCE: '3' })).toContain('label=')
  }, 20_000)

  it('keeps its place while GitHub refuses to answer', () => {
    const refused = Array.from({ length: 8 }, () => ['refused'])
    const quick = { PAUSE: '0.5', SILENCE: '2' }
    expect(find([line(1), ...refused, ['ci-mac-5-1 9']], quick)).toContain('label=')
    // Without a Mac that was heard from, there is nothing to wait for.
    expect(find([['refused']], { ANSWER: '1' })).not.toContain('label=')
  }, 20_000)

  it('gives no label when no Mac answers, one goes quiet, or it takes too long', () => {
    expect(find([['ci-mac-5-1-upload 8', 'ci-mac-51-1 7']], { ANSWER: '1' })).not.toContain('label=')
    expect(find([line(1)], { SILENCE: '1' })).not.toContain('label=')
    const endless = Array.from({ length: 200 }, (_, id) => line(id))
    expect(find(endless, { LINE: '2' })).not.toContain('label=')
  }, 20_000)

  // One that is cut off gives no label and no reason, and the iOS tests then don't run anywhere.
  it('has more time in each workflow than it waits in line', () => {
    const minutes = readFileSync('scripts/ci-mac/find.sh', 'utf8').match(/LINE:-(\d+)/)[1] / 60
    const jobs = ['native', 'nightly']
      .flatMap((name) => readFileSync(`.github/workflows/${name}.yml`, 'utf8').split(/^ {2}(?=[\w-]+:$)/m))
      .filter((job) => job.includes('run: scripts/ci-mac/find.sh'))
    expect(jobs).toHaveLength(3)
    for (const job of jobs) expect(Number(job.match(/timeout-minutes: (\d+)/)[1])).toBeGreaterThan(minutes)
  })
})

describe('register', () => {
  const allowed = `${repo}/.github/workflows/ios-app.yml@refs/heads/main`
  const register = (group) => {
    const calls = vi.fn(async (_, { method }) =>
      Response.json(method === 'GET' ? { runner_groups: [{ id: 3, name: 'ios-ci', ...group }] } : { runner: { id: 9 } })
    )
    vi.stubGlobal('fetch', calls)
    return { calls, done: new GitHub(DEFAULTS, 'token').register('ci-mac-51-2') }
  }

  it('uses the group that lets in one workflow', async () => {
    const { calls, done } = register({ restricted_to_workflows: true, selected_workflows: [allowed] })
    await done
    expect(JSON.parse(calls.mock.calls[1][1].body)).toMatchObject({ runner_group_id: 3, labels: ['ci-mac-51-2'] })
  })

  it('refuses one that lets in anything else', async () => {
    for (const group of [
      { restricted_to_workflows: false, selected_workflows: [] },
      { restricted_to_workflows: false, selected_workflows: [allowed] },
      {
        restricted_to_workflows: true,
        selected_workflows: [allowed, `${repo}/.github/workflows/ci.yml@refs/heads/main`]
      },
      { name: 'Default' }
    ]) {
      const { calls, done } = register(group)
      await expect(done).rejects.toThrow('runner group')
      expect(calls).toHaveBeenCalledTimes(1)
    }
  })
})

it('blocks this Mac and every private network', () => {
  const blocked = softnetArguments.find((each) => each.startsWith('--net-softnet-block='))
  for (const place of ['@host', '10.0.0.0/8', '100.64.0.0/10', '172.16.0.0/12', '192.168.0.0/16'])
    expect(blocked).toContain(place)
})

/** GitHub refuses the whole run when a job calls a workflow that wants more than the job has. */
it('lets each job that calls the iOS workflow read the repository', () => {
  const workflow = readFileSync('.github/workflows/nightly.yml', 'utf8')
  expect(workflow).toContain('permissions: {}\n')
  const calls = workflow.split(/\n(?= {2}\S)/).filter((job) => job.includes('uses: ./'))
  expect(calls).toHaveLength(4)
  // The one that tests also looks for earlier runs.
  for (const job of calls) {
    const looks = job.includes('/native.yml') ? 'actions: read\n      ' : ''
    expect(job).toContain(`permissions:\n      ${looks}contents: read\n`)
  }
})

it('agrees with the workflows on names', () => {
  const files = { test: 'native.yml', again: 'native.yml', upload: 'nightly.yml' }
  for (const [work, { asks, runs }] of Object.entries(WORK)) {
    const workflow = readFileSync(`.github/workflows/${files[work]}`, 'utf8')
    expect(workflow).toContain(`name: ${asks}\n`)
    expect(workflow).toContain(`name: ${runs}\n`)
    const asking = workflow.slice(workflow.indexOf(`name: ${asks}\n`))
    const label = asking.match(/LABEL: (.+)/)[1]
    expect(label.replace('${{ github.run_id }}', push.id).replace('${{ github.run_attempt }}', push.run_attempt)).toBe(
      labelFor(push, work)
    )
  }
})

it('lets test runs wait for their turn without a runner, and cancels none', () => {
  const workflow = readFileSync('.github/workflows/native.yml', 'utf8')
  const job = workflow.split(/^ {2}(?=[\w-]+:$)/m).find((each) => each.startsWith('find-mac:'))
  expect(job).toMatch(/ {4}concurrency:\n {6}group: find-mac-\$\{\{ inputs\.app \|\| 'tests' \}\}\n {6}queue: max\n/)
})

describe('a run whose tests lost our Mac', () => {
  const workflow = readFileSync('.github/workflows/native.yml', 'utf8')
  const jobs = workflow.split(/^ {2}(?=[\w-]+:$)/m)
  const [, , untested, verdict] = jobs
    .find((job) => job.startsWith('native:'))
    .split(/^ {6}- /m)
    .slice(1)
    .map((step) => step.split(/^ {8}run: \|\n/m)[1]?.replace(/^ {10}/gm, ''))
  const run = (script, env) => {
    const { status, stdout } = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: '/dev/null', RETRY: 'run it again', ...env }
    })
    return { passes: status === 0, says: stdout.match(/^::error .*$/gm) ?? [] }
  }

  it('says why', () => {
    const why = (env) => run(untested, env).says[0]
    expect(why({ LABEL: 'a', TRIED: 'true', TRIED_AGAIN: 'true' })).toMatch(/twice.*memory.*run it again/)
    expect(why({ LABEL: 'a', TRIED: 'true', TRIED_AGAIN: 'false' })).toContain('did not take them again')
    expect(why({ LABEL: 'a', TRIED: 'false', TRIED_AGAIN: 'false' })).toContain('Only some of the jobs')
    expect(why({ LABEL: '', TRIED: 'false', TRIED_AGAIN: 'false' })).toContain('None of our Macs')
  })

  it('fails unless the app passed, and names the merges once', () => {
    const wanted = { PINS: 'success', CORE: 'success', ANDROID: 'skipped', WANTED: 'true', COVERS: '- a', NAMES: 'a' }
    const merges = [expect.stringContaining('did not pass')]
    expect(run(verdict, { ...wanted, IOS: 'success' })).toEqual({ passes: true, says: [] })
    expect(run(verdict, { ...wanted, PASSED: 'a run' })).toEqual({ passes: true, says: [] })
    expect(run(verdict, { ...wanted, IOS: 'failure' })).toEqual({ passes: false, says: merges })
    expect(run(verdict, wanted)).toEqual({ passes: false, says: merges })
    expect(run(verdict, { ...wanted, SAID_WHY: 'true' })).toEqual({ passes: false, says: [] })
  })

  it('leaves GitHub’s Macs only what ours may not take', () => {
    const job = jobs.find((each) => each.startsWith('ios-app:'))
    expect(job).toContain('runner: xcode-27')
    expect(job).toContain("needs.find-mac.result == 'skipped'")
  })
})
