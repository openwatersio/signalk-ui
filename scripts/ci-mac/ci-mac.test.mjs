// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkNetwork,
  DEFAULTS,
  GitHub,
  isOurs,
  isAsking,
  isPromised,
  labelFor,
  noRoom,
  softnetArguments,
  totalMB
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
    expect(isAsking([{ name: 'Check pins', status: 'in_progress' }])).toBe(false)
  })

  it('still needs the Mac it was promised', () => {
    expect(isPromised([{ name: 'Test iOS / iOS app on our Mac / Test', status: 'queued' }])).toBe(true)
    expect(isPromised([{ name: 'iOS app on our Mac / Test', status: 'in_progress' }])).toBe(false)
    expect(isPromised([{ name: 'iOS app / Test', status: 'queued' }])).toBe(false)
  })
})

describe('totalMB', () => {
  const top = 'Processes: 700 total\n2026/12/23 14:03:21\n\nPID    MEM\n'

  it('adds up every process', () => {
    expect(totalMB(top + '0      512M\n14*    1G+\n15     2048K-\n16     0B\n')).toBe(1538)
  })

  it('refuses a list it can read only in part', () => {
    expect(() => totalMB('Processes: 700 total')).toThrow()
    expect(() => totalMB(top)).toThrow()
    expect(() => totalMB(top + '14     1G\n15     N/A\n')).toThrow()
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
  const waiting = (job, tried) => {
    const older = { ...push, id: 40 }
    const strangers = { ...push, id: 30, event: 'pull_request' }
    vi.stubGlobal('fetch', async (url) => {
      if (url.includes('/jobs?')) return Response.json({ jobs: [job] })
      return Response.json({ workflow_runs: url.endsWith('=queued') ? [older] : [push, strangers] })
    })
    return new GitHub(DEFAULTS, 'token').waiting(new Map(tried))
  }
  const asking = { name: 'Find a Mac', status: 'in_progress' }
  const promised = { name: 'iOS app on our Mac / Test', status: 'queued' }

  it('takes the oldest first, and one that only asks once', async () => {
    expect((await waiting(asking)).id).toBe(40)
    expect((await waiting(asking, [['ci-mac-40-2', 1]])).id).toBe(51)
    expect(await waiting({ ...asking, status: 'completed' })).toBeUndefined()
  })

  it('tries one that was promised a Mac three times', async () => {
    expect((await waiting(promised, [['ci-mac-40-2', 2]])).id).toBe(40)
    expect((await waiting(promised, [['ci-mac-40-2', 3]])).id).toBe(51)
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

it('agrees with the workflow on names', () => {
  const workflow = readFileSync('.github/workflows/native.yml', 'utf8')
  expect(workflow).toContain('name: Find a Mac\n')
  expect(workflow).toContain('name: iOS app on our Mac\n')
  expect(workflow).toContain("format('ci-mac-{0}-{1}', github.run_id, github.run_attempt)")
  const label = workflow.match(/LABEL: (.+)/)[1]
  expect(label.replace('${{ github.run_id }}', push.id).replace('${{ github.run_attempt }}', push.run_attempt)).toBe(
    labelFor(push)
  )
})
