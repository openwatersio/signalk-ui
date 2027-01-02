import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'

const script = path.join(import.meta.dirname, 'schemas.mjs')

/** Only ever asked where it refuses: anywhere else it would install and run the plugins. */
function refusal(args, env) {
  // Without what this run's own CI says of itself.
  const { GITHUB_ACTIONS: _a, RUNNER_ENVIRONMENT: _r, CI: _c, ...rest } = process.env
  return new Promise((resolve) =>
    execFile(process.execPath, [script, ...args], { env: { ...rest, ...env } }, (error, _out, said) =>
      resolve({ code: error?.code, said })
    )
  )
}

it.each([
  ['a computer of ours', {}],
  ['any other CI', { CI: '1' }],
  ['a runner of our own', { CI: '1', GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' }],
  ['a runner that doesn’t say whose it is', { CI: '1', GITHUB_ACTIONS: 'true' }]
])('refuses to install plugins on %s, and makes nothing', async (_where, env) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'schemas-'))
  try {
    const work = path.join(parent, 'work')
    const { code, said } = await refusal([work], env)
    expect(code).toBe(1)
    expect(said).toContain('only in CI on a GitHub-hosted runner')
    expect(fs.existsSync(work)).toBe(false)
  } finally {
    fs.rmSync(parent, { recursive: true })
  }
})

// Asked with what GitHub's runner says, because this has to stop before the runner is looked at.
it.each([[['--here']], [['--her']], [['--here=1', 'work']], [['one', 'two']]])(
  'takes %j for no folder, wherever it is',
  async (args) => {
    const hosted = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' }
    for (const env of [{}, hosted]) {
      const { code, said } = await refusal(args, env)
      expect(code).toBe(1)
      expect(said).toContain('usage')
    }
  }
)
