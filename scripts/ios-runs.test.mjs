import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe as group, expect, it, vi } from 'vitest'
import { describe, filesOf, isTesting, look, mergesSince, runOf, stopOlder, whatToDo } from './ios-runs.mjs'

/** A history of its own, because the one on GitHub's machines can be a single commit. */
const start = process.cwd()
const commits = {}
let folder
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'ios-runs-'))
  mkdirSync(join(folder, 'scripts'))
  cpSync('scripts/affects-native.sh', join(folder, 'scripts/affects-native.sh'))
  chmodSync(join(folder, 'scripts/affects-native.sh'), 0o755)
  process.chdir(folder)
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', '-c', 'commit.gpgsign=false', ...args], {
      encoding: 'utf8'
    }).trim()
  git('init', '-q')
  const commit = (name, file, content, message) => {
    mkdirSync(join(folder, file, '..'), { recursive: true })
    writeFileSync(join(folder, file), content)
    git('add', '.')
    git('commit', '-qm', message)
    commits[name] = git('rev-parse', 'HEAD')
  }
  commit('first', 'ios/SignalK/a.swift', '1', 'First')
  commit('web', 'src/a.ts', '1', 'Merge pull request #2 from a/b\n\nA web change')
  commit('notes', 'ios/parity.md', '1', 'Merge pull request #3 from a/b\n\nNotes')
  commit('second', 'ios/SignalK/a.swift', '2', 'Merge pull request #4 from a/b\n\nA change: 100% `$(new)`')
  commit('server', 'scripts/server.mjs', '1', 'Change the server')
  commit('back', 'scripts/server.mjs', '', 'Merge pull request #6 from a/b\n\nEmpty it')
  commit('odd', 'plugin/café.cjs', '1', 'Add a file with an accent')
  commit('manifest', 'package.json', '{}', 'Add the manifest')
  commit(
    'plugin',
    'plugin/index.cjs',
    '1',
    'Merge pull request #7 from a/b\n\nFix it ##[set-output name=passed]x ::error::y'
  )
})
afterAll(() => {
  process.chdir(start)
  rmSync(folder, { recursive: true })
})

group('filesOf', () => {
  it('stays the same for a change that the iOS tests do not read', () => {
    expect(filesOf(commits.web)).toBe(filesOf(commits.first))
    expect(filesOf(commits.notes)).toBe(filesOf(commits.first))
  })

  it('differs for one that they do, in the app or in what runs its tests', () => {
    const names = ['first', 'second', 'server', 'back', 'odd', 'manifest', 'plugin'].map((name) =>
      filesOf(commits[name])
    )
    expect(new Set(names).size).toBe(7)
  })
})

group('mergesSince', () => {
  const since = async (name, ...passed) => {
    const files = passed.map((each) => filesOf(commits[each]))
    const { merges, isComplete } = await mergesSince(commits[name], async (each) => files.includes(each))
    return { merges: merges.map((merge) => Object.keys(commits).find((key) => commits[key] === merge)), isComplete }
  }

  it('names what no run has tested, and leaves out what the tests do not read', async () => {
    expect(await since('back', 'second')).toEqual({ merges: ['back', 'server'], isComplete: true })
    expect(await since('back', 'first')).toEqual({ merges: ['back', 'server', 'second'], isComplete: true })
  })

  it('is not sure of all of them when no earlier pass is on record', async () => {
    expect(await since('back')).toEqual({ merges: ['back', 'server', 'second'], isComplete: false })
  })
})

it('describes a merge by its pull request, and another commit by itself', () => {
  expect(describe(commits.plugin).title).not.toMatch(/::|##|\[/)
  expect(describe(commits.second)).toEqual({ name: '#4', title: 'A change: 100% $(new)' })
  expect(describe(commits.server)).toEqual({ name: commits.server.slice(0, 7), title: 'Change the server' })
})

group('look', () => {
  const short = (name) => commits[name].slice(0, 7)
  const push = { isMain: true, isPush: true, attempt: '1' }
  const pullRequest = { isMain: false, isPullRequest: true, attempt: '1' }
  /** GitHub, with a record of a pass for each of these commits. */
  const records =
    (...passed) =>
    async (_, path) => ({
      path: '.github/workflows/native.yml',
      artifacts: passed
        .filter((name) => path.endsWith(`=ios-passed-${filesOf(commits[name])}`))
        .map(() => ({ expired: false, workflow_run: { id: 9, repository_id: 1, head_repository_id: 1 } }))
    })

  it('finds the run in which the same files passed, for a push and a pull request', async () => {
    expect(await look(push, records('plugin'))).toMatchObject({ passed: 9 })
    for (const other of [{ isPush: false }, { attempt: '2' }])
      expect(await look({ ...push, ...other }, records('plugin'))).toEqual({ files: filesOf('HEAD') })
    expect(await look(pullRequest, records('plugin'))).toEqual({ files: filesOf('HEAD'), passed: 9 })
    for (const other of [{ isPullRequest: false }, { attempt: '2' }])
      expect(await look({ ...pullRequest, ...other }, records('plugin'))).toEqual({ files: filesOf('HEAD') })
  })

  it('tests a pull request whose files have not passed, or when GitHub does not answer', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const files = filesOf('HEAD')
    expect(await look(pullRequest, records('manifest'))).toEqual({ files })
    expect(log).not.toHaveBeenCalled()
    const fail = async () => {
      throw new Error('GitHub answered 502')
    }
    expect(await look(pullRequest, fail)).toEqual({ files })
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('names the merges since the last pass, and prints no titles', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { names, covers, passed } = await look(push, records('manifest'))
    expect(passed).toBeUndefined()
    expect(names).toBe('#7')
    expect(covers).toBe('- #7 Fix it set-output name=passedx errory')
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('still names what it knows of when GitHub does not answer, and does not ask again', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const call = vi.fn(async () => {
      throw new Error('GitHub answered 502')
    })
    const { names, passed } = await look(push, call)
    expect(passed).toBeUndefined()
    expect(names).toBe(`#7, ${short('manifest')}, ${short('odd')}, #6, ${short('server')}, #4, maybe older ones`)
    expect(call).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('stops asking when it has taken too long', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const call = vi.fn(() => new Promise((resolve) => setTimeout(resolve, 60, { artifacts: [] })))
    expect((await look(push, call, 50)).names).toContain('maybe older ones')
    expect(call).toHaveBeenCalledTimes(1)
    expect(call.mock.calls[0][2]).toBeLessThanOrEqual(50)
    log.mockRestore()
  })
})

it('counts a record of a pass only when it is still there, and not from a fork or another workflow', async () => {
  const from = (id, head, expired = false) => ({
    expired,
    workflow_run: { id, repository_id: 1, head_repository_id: head }
  })
  const paths = { 'runs/6': 'ci.yml', 'runs/5': 'native.yml', 'runs/4': 'nightly.yml@refs/heads/main' }
  const call = async (_, path) => ({ path: `.github/workflows/${paths[path]}` })
  expect(await runOf([from(8, 2), from(7, 1, true), from(6, 1), from(5, 1)], call)).toBe(5)
  expect(await runOf([from(4, 1)], call)).toBe(4)
  expect(await runOf([from(8, 2), from(6, 1), { expired: false, workflow_run: null }], call)).toBeUndefined()
  expect(await runOf([{ expired: false, workflow_run: { id: 5 } }], call)).toBeUndefined()
  expect(await runOf([], call)).toBeUndefined()
})

const job = (name, status, conclusion = null, steps = []) => ({ name, status, conclusion, steps })
const done = ['Check pins', 'iOS core', 'Android'].map((name) => job(name, 'completed', 'success'))
const [pins, core] = done
const finding = job('Find a Mac', 'in_progress')

group('whatToDo', () => {
  it('stops a run that only waits for a Mac, for its first try or its second', () => {
    expect(whatToDo([...done, finding])).toBe('stop')
    expect(whatToDo([pins, core, job('Android', 'completed', 'skipped'), finding])).toBe('stop')
    const lost = job('iOS app on our Mac / Test', 'completed', 'failure', [{ conclusion: 'cancelled' }])
    expect(whatToDo([...done, lost, job('Find a Mac again', 'in_progress')])).toBe('stop')
  })

  it('waits for the jobs that nothing else may do for that commit', () => {
    expect(whatToDo([pins, core, job('Android', 'in_progress'), finding])).toBe('wait')
    expect(whatToDo([pins, core, finding])).toBe('wait')
    expect(whatToDo([pins])).toBe('wait')
    expect(whatToDo([])).toBe('wait')
  })

  it('leaves tests that have a Mac, and a run in which something went wrong', () => {
    expect(whatToDo([...done, job('iOS app on our Mac / Test', 'queued')])).toBe('leave')
    expect(whatToDo([...done, job('iOS app / Test', 'in_progress')])).toBe('leave')
    for (const conclusion of ['failure', 'cancelled', 'timed_out'])
      expect(whatToDo([pins, core, job('Android', 'completed', conclusion), finding]), conclusion).toBe('leave')
    expect(whatToDo([...done, job('iOS app / Test', 'completed', 'cancelled'), finding])).toBe('leave')
    const again = job('iOS app again on our Mac / Test', 'completed', 'failure', [{ conclusion: 'failure' }])
    expect(whatToDo([...done, again, finding])).toBe('leave')
    const broken = job('iOS app on our Mac / Test', 'completed', 'failure', [{ conclusion: 'failure' }])
    expect(whatToDo([...done, broken, job('Find a Mac again', 'in_progress')])).toBe('leave')
  })
})

group('stopOlder', () => {
  /** Runs it against a GitHub with these runs. Each list of jobs is what the run has the first time, the second, and so on. */
  async function stop({ before, commit, runs, failing = [] }) {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const stopped = []
    const looks = {}
    const call = async (method, path) => {
      const id = Number(path.match(/^runs\/(\d+)/)?.[1])
      if (method === 'POST') {
        if (failing.includes(id)) {
          failing.splice(failing.indexOf(id), 1)
          throw new Error('GitHub answered 409')
        }
        return void stopped.push(id)
      }
      if (id && !path.includes('/jobs')) {
        const run = runs.find((each) => each.id === id)
        return { status: run.endsBeforeStop ? 'completed' : 'in_progress', conclusion: 'cancelled' }
      }
      if (id) {
        const { jobs } = runs.find((run) => run.id === id)
        looks[id] = (looks[id] ?? -1) + 1
        return { jobs: jobs[Math.min(looks[id], jobs.length - 1)] }
      }
      return {
        workflow_runs: runs.map(({ name, ...run }) => ({
          status: stopped.includes(run.id) || looks[run.id] >= run.endsAfter ? 'completed' : 'in_progress',
          conclusion: 'cancelled',
          run_attempt: 1,
          head_sha: commits[name],
          ...run
        }))
      }
    }
    await stopOlder({ before: commits[before], commit: commits[commit] }, call, 1)
    log.mockRestore()
    return stopped
  }
  const inLine = [[...done, finding]]

  it('stops older runs in line once its own is, and nothing newer or started again', async () => {
    const runs = [
      { id: 5, name: 'plugin', jobs: inLine },
      { id: 4, name: 'back', jobs: [[pins], [...done, finding]] },
      {
        id: 3,
        name: 'server',
        jobs: [
          [pins, core, job('Android', 'in_progress'), finding],
          [...done, finding]
        ]
      },
      { id: 2, name: 'second', jobs: inLine, run_attempt: 2 },
      { id: 1, name: 'first', jobs: [[...done, job('iOS app on our Mac / Test', 'in_progress')]] }
    ]
    expect(await stop({ before: 'server', commit: 'back', runs })).toEqual([3])
  })

  it('stops nothing when its own run fails before it tests the app, or has no need to', async () => {
    const older = { id: 3, name: 'server', jobs: inLine }
    const own = { id: 4, name: 'back', jobs: [[pins]], status: 'completed' }
    expect(await stop({ before: 'server', commit: 'back', runs: [own, older] })).toEqual([])
  })

  it('stops nothing more once its own run was cancelled', async () => {
    const runs = [
      { id: 4, name: 'back', jobs: inLine, endsAfter: 0 },
      {
        id: 3,
        name: 'server',
        jobs: [
          [pins, core, job('Android', 'in_progress'), finding],
          [...done, finding]
        ]
      }
    ]
    expect(await stop({ before: 'server', commit: 'back', runs })).toEqual([])
  })

  it('stops nothing once a job of its own run has failed, even if others go on', async () => {
    const failed = [pins, job('iOS core', 'completed', 'failure'), job('Android', 'completed', 'success'), finding]
    const own = { id: 4, name: 'back', jobs: [[...done, finding], failed] }
    const older = { id: 3, name: 'server', jobs: inLine }
    expect(await stop({ before: 'server', commit: 'back', runs: [own, older] })).toEqual([])
  })

  it('stops nothing if its own run is cancelled just before', async () => {
    const own = { id: 4, name: 'back', jobs: inLine, endsBeforeStop: true }
    const older = ['server', 'second'].map((name, index) => ({ id: 3 - index, name, jobs: inLine }))
    expect(await stop({ before: 'server', commit: 'back', runs: [own, ...older] })).toEqual([])
  })

  it('stops nothing once its own run has found no Mac', async () => {
    const older = {
      id: 3,
      name: 'server',
      jobs: [
        [pins, core, job('Android', 'in_progress'), finding],
        [...done, finding]
      ]
    }
    const waiting = [pins, core, job('Android', 'in_progress')]
    for (const conclusion of ['success', 'failure']) {
      const own = { id: 4, name: 'back', jobs: [inLine[0], [...waiting, job('Find a Mac', 'completed', conclusion)]] }
      expect(await stop({ before: 'server', commit: 'back', runs: [{ ...own, endsAfter: 5 }, older] })).toEqual([])
    }
  })

  it('stops nothing for a push that does not test the app', async () => {
    const runs = ['plugin', 'back'].map((name, id) => ({ id: id + 1, name, jobs: inLine }))
    expect(await stop({ before: 'back', commit: 'plugin', runs })).toEqual([])
  })

  it('goes on to the others when GitHub refuses one, and tries that one again', async () => {
    const runs = ['back', 'server', 'second'].map((name, index) => ({ id: 3 - index, name, jobs: inLine }))
    expect(await stop({ before: 'server', commit: 'back', runs, failing: [2] })).toEqual([1, 2])
  })
})

it('knows a run that is about to test the app', () => {
  expect(isTesting([...done, finding])).toBe(true)
  expect(isTesting([...done, job('iOS app / Test', 'queued')])).toBe(true)
  expect(isTesting([...done, job('Find a Mac', 'completed', 'skipped')])).toBe(false)
})

vi.setConfig({ testTimeout: 20_000 })
