import type { RJSFSchema } from '@rjsf/utils'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { settingsGroups } from './pages'
import contract from '../../test/contract/settings-forms.json'
import { asFile, type FormFile, lossesOf, questionFor, restartFor, schemaFor, toForm, toServer } from './binding'
import * as antennasCode from './antennas'
import { asObject, withDefaults } from './defaults'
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

/** Each setting that has no default of its own, by where its value is in the form. Lists start empty. */
const withoutDefault = (schema: RJSFSchema, path: string[] = []): string[][] =>
  Object.entries(schema.properties ?? {}).flatMap(([name, child]) =>
    typeof child !== 'object' || child.type === 'array'
      ? []
      : child.properties
        ? withoutDefault(child, [...path, name])
        : child.default === undefined
          ? [[...path, name]]
          : []
  )

const at = (value: unknown, path: string[]): unknown =>
  path.reduce<unknown>((part, name) => (part as Record<string, unknown> | undefined)?.[name], value)

/** The code a file names with `convert`. */
const converters: Record<string, { toForm: (loaded: never) => unknown; toServer: (form: never) => unknown }> = {
  antennas: antennasCode
}

interface Save {
  form: Record<string, unknown>
  body: unknown
  restart?: string | null
  asks?: string | null
  losses?: string[]
}

describe.each(contract.cases)('$name', ({ form, loaded, shows, values, saves }) => {
  const file = files[form]!
  const code = file.convert ? converters[file.convert]! : undefined

  it('shows the settings for this server, with what it has for them', () => {
    expect(settingsOf(schemaFor(file, loaded))).toEqual(shows)
    expect(sent(code ? code.toForm(loaded as never) : toForm(file, loaded))).toEqual(values)
  })

  it('starts a setting that has no value and no default as empty, a menu included', () => {
    const schema = asObject(schemaFor(file, loaded))
    const started = sent(withDefaults(schema, code ? code.toForm(loaded as never) : toForm(file, loaded)))
    for (const path of withoutDefault(schema)) expect([path, at(started, path)]).toEqual([path, at(values, path)])
  })

  it.each((saves as Save[]).map((save, index) => ({ index, ...save })))('sends save $index', (save) => {
    const body = code ? code.toServer(save.form as never) : toServer(file, loaded, save.form)
    expect(sent(body)).toEqual(save.body)
    if (!code) expect(restartFor(file, loaded, save.form) ?? null).toBe(save.restart)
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

it('has a case for every file', () => {
  expect([...new Set(contract.cases.map(({ form }) => form))].sort()).toEqual(Object.keys(files).sort())
})

describe.each(Object.entries(files))('%s', (_, file) => {
  const KEYWORDS = ['x-at', 'x-when', 'x-empty', 'x-restart', 'x-loss', 'x-other', 'x-choices', 'x-others']
  const PAGE = ['address', 'title', 'lead', 'load', 'save', 'restart', 'confirm', 'convert', 'errors', 'schema']
  const walk = (node: unknown, visit: (node: Record<string, unknown>) => void) => {
    if (Array.isArray(node)) return node.forEach((child) => walk(child, visit))
    if (!node || typeof node !== 'object') return
    visit(node as Record<string, unknown>)
    Object.values(node).forEach((child) => walk(child, visit))
  }

  it('uses only the format’s own words', () => {
    expect(Object.keys(file).filter((key) => !PAGE.includes(key))).toEqual([])
    const { to, method, ...rest } = file.save
    expect([to, method].every(Boolean)).toBe(true)
    expect(Object.keys(rest).filter((key) => !['with', 'keep', 'drop', 'dropEmpty'].includes(key))).toEqual([])
    walk(file.schema, (node) => {
      for (const [name, rule] of Object.entries(
        (node.dependencies ?? {}) as Record<string, { oneOf: Record<string, unknown>[] }>
      ))
        for (const branch of rule.oneOf)
          expect((branch.properties as Record<string, unknown>)[name]).toHaveProperty('const')
      expect(Object.keys(node).filter((key) => key.startsWith('x-') && !KEYWORDS.includes(key))).toEqual([])
      const when = node['x-when']
      if (when && typeof when === 'object') {
        const { at, ...test } = when as Record<string, unknown>
        expect(typeof at).toBe('string')
        expect(Object.keys(test)).toHaveLength(1)
        expect(['is', 'not', 'type']).toContain(Object.keys(test)[0])
      } else if (when !== undefined) expect(when).toBe('present')
    })
  })

  it('names the page and the addresses that the web UI uses', () => {
    const pages = settingsGroups({ isSecure: true, canChooseHistory: true, hasPhotos: true }).flatMap((g) => g.pages)
    expect(pages.find((page) => page.to === file.address)?.title).toBe(file.title)
    const requests = readFileSync('src/server/queries.ts', 'utf8')
    const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    expect(requests).toMatch(new RegExp(`request(<[^(]*>)?\\('${quoted(file.load)}'\\)`))
    expect(requests).toMatch(
      new RegExp(`request(<[^(]*>)?\\(\\s*'${quoted(file.save.to)}',\\s*\\{\\s*method: '${file.save.method}'`)
    )
  })
})

it('adds no choice for an expiration that is saved empty', () => {
  const titles = (expiration: unknown) =>
    (schemaFor(files.security!, { expiration }).properties!.expiration as { oneOf: { title: string }[] }).oneOf.map(
      ({ title }) => title
    )
  expect(titles('')).toEqual(titles('NEVER'))
  expect(titles('12h')).toContain('Expires after 12h')
})

it('reads a name with a slash in it as one step', () => {
  const loaded = { options: {}, interfaces: { 'a/b': true, 'c~d': false } }
  const form = toForm(files.features!, loaded)
  expect(form).toEqual({ tools: { 'a/b': true, 'c~d': false } })
  expect(toServer(files.features!, loaded, form).interfaces).toEqual(loaded.interfaces)
})
