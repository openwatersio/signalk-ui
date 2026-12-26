// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const SEARCH = 'https://registry.npmjs.org/-/v1/search?size=250&from=0&text=keywords:signalk-webapp'
const tagsOf = (name) => `https://registry.npmjs.org/-/package/${name}/dist-tags`

let folder
let npm
beforeEach(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'npm-search-'))
  const has = (at, name, version) => {
    fs.mkdirSync(path.join(folder, at, name), { recursive: true })
    fs.writeFileSync(path.join(folder, at, name, 'package.json'), JSON.stringify({ name, version }))
  }
  has('config', 'signalk-ui', '0.1.0')
  has('server', '@mxtommy/kip', '4.0.0')
  has('global', 'signalk-server', '2.0.0')
  npm = vi.fn(async (url) =>
    Response.json(
      url === SEARCH
        ? {
            total: 3,
            objects: ['signalk-ui', '@mxtommy/kip', '@signalk/calibration'].map((name) => ({
              package: { name, version: '9.0.0', keywords: ['signalk-webapp'] }
            }))
          }
        : { latest: '9.0.0', beta: '10.0.0-beta.1' }
    )
  )
  vi.stubGlobal('fetch', npm)
  vi.stubEnv('NPM_SEARCHES', path.join(folder, 'searches'))
  vi.stubEnv('NPM_STARTS_WITH', JSON.stringify(['config', 'server', 'global'].map((at) => path.join(folder, at))))
  vi.resetModules()
  await import('./npm-search.mjs')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fs.rmSync(folder, { recursive: true, force: true })
})

const ask = async (url) => (await fetch(url)).json()

it('lists what the servers start with at the version they have, and anything else as npm does', async () => {
  const expected = [
    { name: 'signalk-ui', version: '0.1.0', keywords: ['signalk-webapp'] },
    { name: '@mxtommy/kip', version: '4.0.0', keywords: ['signalk-webapp'] },
    { name: '@signalk/calibration', version: '9.0.0', keywords: ['signalk-webapp'] }
  ]
  // From npm, and then from the answer that was kept.
  for (let time = 0; time < 2; time++) expect((await ask(SEARCH)).objects.map((each) => each.package)).toEqual(expected)
  expect(npm).toHaveBeenCalledTimes(1)
})

it('says that version is the latest, for Signal K too', async () => {
  expect((await ask(tagsOf('signalk-server'))).latest).toBe('2.0.0')
  expect(await ask(tagsOf('@mxtommy/kip'))).toEqual({ latest: '4.0.0', beta: '10.0.0-beta.1' })
  expect(await ask(tagsOf('@signalk/calibration'))).toEqual({ latest: '9.0.0', beta: '10.0.0-beta.1' })
})

it('leaves alone what Signal K would skip', async () => {
  const objects = [null, {}, { package: { name: null } }, { package: { name: 'signalk-ui', version: null } }]
  npm.mockResolvedValueOnce(Response.json({ total: 4, objects }))
  expect((await ask(SEARCH)).objects).toEqual(objects)
})
