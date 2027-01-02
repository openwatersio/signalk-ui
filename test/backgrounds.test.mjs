import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import backgrounds from '../plugin/backgrounds.cjs'
import list from '../plugin/backgrounds.json'

const dir = mkdtempSync(join(tmpdir(), 'backgrounds-'))

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

it('fetches a full photo before the small ones that wait', async () => {
  const fetched = []
  const answers = []
  vi.stubGlobal('fetch', (address) => {
    fetched.push(address)
    return new Promise((resolve) => answers.push(() => resolve({ ok: false, status: 503, url: address })))
  })
  const plugin = backgrounds({ getDataDirPath: () => dir })
  plugin.start()
  const ask = (name) =>
    new Promise((resolve) =>
      plugin.handle({ method: 'GET', path: `/backgrounds/${name}.jpg` }, { sendStatus: resolve }, resolve)
    )
  const ids = list.slice(0, 7).map((photo) => photo.id)
  const asked = ids.slice(0, 6).map((id) => ask(`${id}.small`))
  asked.push(ask(ids[6]))
  // Four at once.
  expect(fetched).toHaveLength(4)
  answers[0]()
  await vi.waitFor(() => expect(fetched).toHaveLength(5))
  expect(fetched[4]).toContain(`/${ids[6]}/`)
  while (fetched.length < 7) {
    answers.forEach((answer) => answer())
    await new Promise((resolve) => setTimeout(resolve))
  }
  answers.forEach((answer) => answer())
  expect(await Promise.all(asked)).toEqual(Array(7).fill(503))
})
