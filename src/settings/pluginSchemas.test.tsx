import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { RJSFSchema, UiSchema } from '@rjsf/utils'
import { Component, type ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterAll, expect, it, vi } from 'vitest'
import validator from '@rjsf/validator-ajv8'
import { asObject, startingConfiguration, withDefaults } from './defaults'
import SettingsForm from './SettingsForm'

/*
 * Whole settings schemas through the form: each case is a schema as a plugin gives it to the server, with settings a
 * boat could have stored for it. The cases in test/plugin-schemas hold what real plugins' schemas were found to need.
 *
 * The plugin report (scripts/plugin-report) runs this over the schemas of published plugins: PLUGIN_SCHEMAS_DIR reads
 * the cases from another folder, and PLUGIN_SCHEMAS_OUT writes what each one did to a file instead of failing.
 */

interface Fixture {
  package: string
  version?: string
  schema: RJSFSchema
  uiSchema?: UiSchema
  /** `saves: false` marks settings the form won't save as they are, such as ones without a setting the plugin requires. */
  /** `saved` is exactly what a save sends, where the case says. */
  stored: { name: string; configuration?: unknown; saves?: false; valid?: boolean; saved?: unknown }[]
}

const DIR = process.env.PLUGIN_SCHEMAS_DIR ?? 'test/plugin-schemas'
const OUT = process.env.PLUGIN_SCHEMAS_OUT

const fixtures = readdirSync(DIR)
  .filter((file) => file.endsWith('.json'))
  .map((file) => JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Fixture)

class Caught extends Component<{ children: ReactNode; onError: (error: Error) => void }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override componentDidCatch(error: Error) {
    this.props.onError(error)
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null)) as unknown
const isMap = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

interface Differences {
  added: string[]
  removed: string[]
  changed: string[]
}

/** Where what was saved differs from what was stored: what it adds, what it drops and what it changes. */
function differences(
  stored: unknown,
  saved: unknown,
  at = '',
  found: Differences = { added: [], removed: [], changed: [] }
) {
  if (isMap(stored) && isMap(saved)) {
    for (const key of new Set([...Object.keys(stored), ...Object.keys(saved)])) {
      const where = `${at}.${key}`
      if (!(key in stored)) found.added.push(`${where}=${JSON.stringify(saved[key])}`)
      else if (!(key in saved)) found.removed.push(where)
      else differences(stored[key], saved[key], where, found)
    }
  } else if (Array.isArray(stored) && Array.isArray(saved) && stored.length === saved.length) {
    stored.forEach((item, i) => differences(item, saved[i], `${at}[${i}]`, found))
  } else if (JSON.stringify(stored) !== JSON.stringify(saved)) {
    found.changed.push(`${at || '.'}: ${JSON.stringify(stored)} -> ${JSON.stringify(saved)}`)
  }
  return found
}

/** Where saving put a null that wasn't stored, however deep. A heading saved as a setting looks like this. */
function nullsAdded(stored: unknown, saved: unknown, at = ''): string[] {
  if (saved === null) return stored === null ? [] : [at || '.']
  if (Array.isArray(saved))
    return saved.flatMap((item, i) => nullsAdded(Array.isArray(stored) ? stored[i] : undefined, item, `${at}[${i}]`))
  if (!isMap(saved)) return []
  return Object.entries(saved).flatMap(([key, value]) =>
    nullsAdded(isMap(stored) ? stored[key] : undefined, value, `${at}.${key}`)
  )
}

/** Settings at the top of the form whose title isn't on the page, and chosen menu items that show without their name. */
function unseen(fixture: Fixture, configuration: unknown) {
  const page = document.body.textContent ?? ''
  const value = (configuration ?? {}) as Record<string, unknown>
  const missing: string[] = []
  const unnamed: string[] = []
  for (const [name, given] of Object.entries(fixture.schema?.properties ?? {})) {
    const property = given as RJSFSchema & { enumNames?: unknown[] }
    const ui = (fixture.uiSchema?.[name] ?? {}) as UiSchema
    const options = (ui['ui:options'] ?? {}) as Record<string, unknown>
    if (ui['ui:widget'] === 'hidden' || property.type === 'null' || options.label === false) continue
    const title = (ui['ui:title'] as string | undefined) ?? property.title ?? name
    if (typeof title === 'string' && title.trim() && !page.includes(title.trim())) missing.push(name)
    const at = Array.isArray(property.enum) ? property.enum.indexOf(value[name] as never) : -1
    // Names in the uiSchema win, and they aren't the ones looked for here.
    const label = at >= 0 && !ui['ui:enumNames'] && !options.enumNames ? property.enumNames?.[at] : undefined
    if (label && String(label) !== String(value[name]) && !page.includes(String(label)))
      unnamed.push(`${name}: ${String(label)}`)
  }
  return { missing, unnamed }
}

const results: unknown[] = []
afterAll(() => {
  if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1))
})

const cases = fixtures.flatMap((fixture) =>
  fixture.stored.map((stored) => [`${fixture.package}: ${stored.name}`, fixture, stored] as const)
)

it.skipIf(!!process.env.PLUGIN_SCHEMAS_DIR)(
  'opens every case as a plugin never set up and as one with nothing stored',
  () => {
    expect(fixtures.length).toBeGreaterThan(0)
    for (const fixture of fixtures)
      expect(
        fixture.stored.map((stored) => stored.name),
        fixture.package
      ).toEqual(expect.arrayContaining(['never set up', 'empty']))
  }
)

it.each(cases)('%s', async (_, fixture, stored) => {
  const onSave = vi.fn()
  let thrown: Error | undefined
  const said: string[] = []
  const hear = (...args: unknown[]) => void said.push(args.map(String).join(' ').slice(0, 240))
  const quiet = [
    vi.spyOn(console, 'error').mockImplementation(hear),
    vi.spyOn(console, 'warn').mockImplementation(hear)
  ]
  const form = (
    <Caught onError={(error) => (thrown = error)}>
      <SettingsForm
        schema={fixture.schema}
        uiSchema={fixture.uiSchema}
        configuration={stored.configuration}
        isSaving={false}
        isFirstTime={false}
        canSearch
        isPlugin
        onSave={onSave}
      />
    </Caught>
  )
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: form }])} />)
  await act(async () => {})
  const result: Record<string, unknown> = { package: fixture.package, stored: stored.name }
  // Whether the app itself takes a new plugin's settings as ready to save, which is what turning it on asks.
  if (stored.configuration === undefined || JSON.stringify(stored.configuration) === '{}')
    result.isReady = startingConfiguration(fixture.schema).isComplete
  // What the form checks on save is the stored settings with the plugin's defaults filled in. Where the schema accepts
  // that, the form has to save it.
  try {
    const schema = asObject(fixture.schema)
    result.accepts = validator.isValid(schema, withDefaults(schema, stored.configuration, true), schema)
  } catch {
    // A schema whose defaults can't be filled in can't be drawn either, and that is what the result then says.
    result.accepts = false
  }
  results.push(result)
  const element = document.getElementById('settings')
  if (thrown || !element) {
    result.threw = thrown?.message ?? 'no form'
  } else {
    result.unsavedOnOpen = !!screen.queryByRole('button', { name: 'Save' })
    const unsupported = /Unsupported field schema[^.]*|Unknown field type[^.]*|Missing items definition/.exec(
      document.body.textContent ?? ''
    )
    if (unsupported) result.unsupported = unsupported[0].slice(0, 200)
    const { missing, unnamed } = unseen(fixture, stored.configuration)
    if (missing.length) result.missing = missing
    if (unnamed.length) result.unnamed = unnamed
    try {
      await act(async () => {
        fireEvent.submit(element)
      })
    } catch (error) {
      result.threw = `on save: ${error instanceof Error ? error.message : String(error)}`
    }
    if (onSave.mock.calls.length) {
      try {
        const saved = plain(onSave.mock.calls[0]![0])
        Object.assign(result, differences(plain(stored.configuration ?? {}), saved), { saved })
        result.nulls = nullsAdded(plain(stored.configuration ?? {}), saved)
      } catch (error) {
        result.threw = `comparing what was saved: ${error instanceof Error ? error.message : String(error)}`
      }
    } else {
      result.refused = [...document.querySelectorAll('[role=alert]')].map(
        (alert) => `${alert.id}: ${alert.textContent}`
      )
    }
  }
  quiet.forEach((spy) => spy.mockRestore())
  if (said.length) result.said = [...new Set(said)]
  cleanup()
  if (OUT) return

  expect(result.threw, 'draws').toBeUndefined()
  expect(result.unsupported, 'draws every setting').toBeUndefined()
  expect(result.missing, 'shows every title').toBeUndefined()
  expect(result.unnamed, 'names the chosen menu item').toBeUndefined()
  expect(result.unsavedOnOpen, 'has nothing to save when it opens').toBe(false)
  expect(!result.refused, 'saves, unless the fixture says these settings can’t be').toBe(stored.saves !== false)
  // The report takes a refusal for a fault where the schema accepts the settings, so the two have to agree here.
  expect(result.accepts, 'is refused only what the schema doesn’t accept').toBe(!result.refused)
  if (stored.saved !== undefined) expect(result.saved, 'saves what the case says').toEqual(stored.saved)
  // Saving may add the defaults of settings that weren't stored. It never drops or alters one that was.
  expect(result.removed ?? [], 'keeps every stored setting').toEqual([])
  expect(result.changed ?? [], 'leaves every stored setting as it was').toEqual([])
})
