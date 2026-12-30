import type { RJSFSchema } from '@rjsf/utils'
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/settings-forms.json'
import { asFile, type FormFile, lossesOf, questionFor, restartFor, schemaFor, toForm, toServer } from './binding'
import antennas from './forms/antennas.json'
import boat from './forms/boat.json'
import dataLogs from './forms/data-logs.json'
import features from './forms/features.json'
import network from './forms/network.json'
import security from './forms/security.json'
import timeouts from './forms/timeouts.json'

const files: Record<string, FormFile> = {
  antennas: asFile(antennas),
  boat: asFile(boat),
  'data-logs': asFile(dataLogs),
  features: asFile(features),
  network: asFile(network),
  security: asFile(security),
  timeouts: asFile(timeouts)
}

/** Where each setting's value is in the form, in order. */
const settingsOf = (schema: RJSFSchema, path: string[] = []): string[] =>
  Object.entries(schema.properties ?? {}).flatMap(([name, child]) =>
    typeof child === 'object' && child.properties ? settingsOf(child, [...path, name]) : [[...path, name].join('.')]
  )

const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe.each(contract.cases)('$name', ({ form, loaded, shows, values, saves }) => {
  const file = files[form]!

  it('shows the settings for this server, with what it has for them', () => {
    expect(settingsOf(schemaFor(file, loaded))).toEqual(shows)
    expect(toForm(file, loaded)).toEqual(values)
  })

  it.each(saves.map((save, index) => ({ index, ...save })))('sends save $index', (save) => {
    expect(sent(toServer(file, loaded, save.form))).toEqual(save.body)
    expect(restartFor(file, loaded, save.form) ?? null).toBe(save.restart)
    if ('asks' in save) {
      const losses = lossesOf(file, loaded, save.form)
      expect(losses.map(({ title }) => title)).toEqual(save.losses)
      expect(questionFor(file, losses)?.title ?? null).toBe(save.asks)
    }
  })
})

it.each(Object.entries(files))('%s keeps its own keywords out of the form', (_, file) => {
  expect(JSON.stringify(schemaFor(file, {}))).not.toMatch(/"x-/)
})

it('leaves a setting out when the server’s answer doesn’t fit a switch', () => {
  const listed = { options: { trustProxy: 'loopback' } }
  expect(settingsOf(schemaFor(files.network!, listed))).not.toContain('advanced.trustProxy')
  expect(toServer(files.network!, listed, toForm(files.network!, listed)).options).not.toHaveProperty('trustProxy')
})

it('brings back what was saved for a setting that shows after a choice', () => {
  const schema = schemaFor(files['data-logs']!, { options: {}, logCountToKeep: 24 })
  expect(JSON.stringify(schema.dependencies)).toContain('"default":24')
})

it('gives a setting the choices that are named for it', () => {
  const schema = schemaFor(files.antennas!, {}, { positionSources: ['gps.1', 'gps.2'] })
  expect(JSON.stringify(schema)).toContain('"enum":["gps.1","gps.2"]')
})
