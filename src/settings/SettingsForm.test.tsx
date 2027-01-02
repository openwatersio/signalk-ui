import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RJSFSchema } from '@rjsf/utils'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { antennaSchema } from './antennas'
import { boatSchema, toForm as boatForm } from './boat'
import { connectionSchema, explainErrors as explainConnection } from './connections'
import { timeouts, timeoutsSchema } from './data'
import { startingConfiguration } from './defaults'
import { explainErrors as explainUser, newUserSchema } from './security'
import SettingsForm from './SettingsForm'

function show(
  schema: RJSFSchema,
  configuration: unknown,
  more: Partial<Parameters<typeof SettingsForm>[0]> = {},
  address = '/'
) {
  const onSave = vi.fn()
  const form = (
    <SettingsForm
      schema={schema}
      configuration={configuration}
      isSaving={false}
      isFirstTime={false}
      onSave={onSave}
      {...more}
    />
  )
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: form }], { initialEntries: [address] })} />)
  return { onSave, user: userEvent.setup() }
}
const save = () => screen.getByRole('button', { name: 'Save' })

const schema: RJSFSchema = {
  required: ['name'],
  properties: {
    name: { type: 'string', title: 'Name' },
    radius: { type: 'number', title: 'Radius', default: 30 },
    loud: { type: 'boolean', title: 'Loud' },
    level: { type: 'string', title: 'Level', enum: ['warn', 'alarm'] },
    sensors: {
      type: 'array',
      title: 'Sensors',
      items: { type: 'object', properties: { label: { type: 'string', title: 'Label' } } }
    }
  }
}

it('offers to save only once something changes, and keeps settings it does not know', async () => {
  const { onSave, user } = show(schema, { name: 'Bow', mystery: { kept: [1, 2] } })
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  await user.click(screen.getByRole('switch', { name: 'Loud' }))
  await user.clear(screen.getByLabelText('Radius'))
  await user.type(screen.getByLabelText('Radius'), '45.5')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ name: 'Bow', radius: 45.5, loud: true, sensors: [], mystery: { kept: [1, 2] } })
})

it('can’t cancel what is already being saved', async () => {
  const { user } = show(schema, { name: 'Bow' }, { isSaving: true })
  await user.type(screen.getByLabelText(/^Name/), ' anchor')
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true)
})

it('has nothing unsaved when a default brings up more settings with defaults', async () => {
  show(connectionSchema([]), { enabled: true, logging: false })
  expect(await screen.findByLabelText('Baud rate')).toHaveProperty('value', '115200')
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

it('undoes changes', async () => {
  const { user } = show(schema, { name: 'Bow' })
  await user.type(screen.getByLabelText(/^Name/), ' anchor')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByLabelText(/^Name/)).toHaveProperty('value', 'Bow')
})

it('has nothing to save when it opens on a heading, which plugins make from a setting that is always null', async () => {
  const heading: RJSFSchema = { type: 'null', title: 'Notifications' }
  const { onSave, user } = show(
    {
      properties: {
        path: { type: 'string', title: 'Path', default: '/charts' },
        heading,
        more: { type: 'object', properties: { heading } },
        kind: {
          type: 'object',
          oneOf: [{ title: 'One', properties: { heading, name: { type: 'string', title: 'Name' } } }]
        }
      }
    },
    { path: '/charts' }
  )
  expect(await screen.findAllByLabelText('Path')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  await user.type(screen.getByLabelText('Path'), '/more')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ path: '/charts/more' }))
})

it('saves a heading that the plugin requires', async () => {
  const { onSave, user } = show(
    {
      required: ['heading'],
      properties: { heading: { type: 'null', title: 'Notifications' }, name: { type: 'string', title: 'Name' } }
    },
    {}
  )
  await user.type(await screen.findByLabelText('Name'), 'Bow')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ heading: null, name: 'Bow' })
})

it('has something to save once an empty group is added', async () => {
  const named: RJSFSchema = { type: 'object', properties: { label: { type: 'string', title: 'Label' } } }
  const { user } = show(
    {
      properties: {
        engines: { type: 'object', title: 'Engines', additionalProperties: named }
      }
    },
    {}
  )
  await user.click(await screen.findByRole('button', { name: /^Add/ }))
  expect(save()).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

it('says what is wrong next to the setting, and does not save', async () => {
  const { onSave, user } = show(schema, { name: 'Bow' })
  await user.clear(screen.getByLabelText(/^Name/))
  await user.click(save())
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe('Required')
})

it('still says what is wrong when choices arrive after saving, and leaves the cursor alone', async () => {
  const short: RJSFSchema = {
    ...schema,
    properties: { ...schema.properties, name: { type: 'string', title: 'Name', maxLength: 3 } }
  }
  const late: RJSFSchema = {
    ...short,
    properties: { ...short.properties, port: { type: 'string', title: 'Port', examples: ['/dev/ttyUSB7'] } }
  }
  let arrive = () => {}
  function Late() {
    const [current, setCurrent] = useState(short)
    arrive = () => setCurrent(late)
    return (
      <SettingsForm
        schema={current}
        configuration={{ name: 'Bow' }}
        isSaving={false}
        isFirstTime={false}
        onSave={vi.fn()}
      />
    )
  }
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Late /> }])} />)
  const user = userEvent.setup()
  await user.type(screen.getByLabelText(/^Name/), 'sprit')
  await user.click(save())
  const problem = screen.getByRole('alert').textContent
  expect(document.activeElement).toBe(screen.getByLabelText(/^Name/))
  await user.click(screen.getByLabelText('Radius'))
  act(() => arrive())
  expect(screen.getByLabelText('Port')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe(problem)
  expect(document.activeElement).toBe(screen.getByLabelText('Radius'))

  // The next Save goes to what is wrong again.
  await user.click(save())
  expect(document.activeElement).toBe(screen.getByLabelText(/^Name/))
})

it('marks nothing more when choices arrive, and nothing that was put right', async () => {
  const strict: RJSFSchema = {
    properties: {
      name: { type: 'string', title: 'Name', maxLength: 3 },
      note: { type: 'string', title: 'Note', maxLength: 3 },
      port: { type: 'string', title: 'Port', enum: ['a'] }
    }
  }
  let arrive = () => {}
  function Late() {
    const [current, setCurrent] = useState(strict)
    arrive = () =>
      setCurrent(({ properties }) => {
        const choices = [...(properties!.port as RJSFSchema).enum!, 'b']
        return { properties: { ...properties, port: { type: 'string', title: 'Port', enum: choices } } }
      })
    return (
      <SettingsForm
        schema={current}
        configuration={{ name: 'Bowsprit', note: 'Wet', port: 'b' }}
        isSaving={false}
        isFirstTime={true}
        onSave={vi.fn()}
      />
    )
  }
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Late /> }])} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Save and enable' }))
  // The name is too long, and the port is not a choice yet.
  expect(screen.getAllByRole('alert')).toHaveLength(2)
  await user.type(screen.getByLabelText('Note'), 'ter')
  act(() => arrive())
  // The port is a choice now, and nobody has saved the note.
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByLabelText(/^Name/).getAttribute('aria-invalid')).toBe('true')

  // A name that is being changed isn't marked until it is saved again.
  await user.type(screen.getByLabelText(/^Name/), 's')
  expect(screen.queryByRole('alert')).toBeNull()
  act(() => arrive())
  expect(screen.queryByRole('alert')).toBeNull()
})

it('adds, names and removes items of a list', async () => {
  const { onSave, user } = show(schema, { name: 'Bow', sensors: [{ label: 'Fridge' }] })
  await user.click(screen.getByRole('button', { name: 'Add to Sensors' }))
  await user.type(screen.getByLabelText('Label'), 'Cabin')
  expect(screen.getByRole('button', { name: 'Cabin' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Fridge' }))
  await user.click(screen.getByRole('button', { name: 'Remove Fridge' }))
  await user.click(save())
  expect(onSave.mock.lastCall![0]).toMatchObject({ sensors: [{ label: 'Cabin' }] })
})

it('doesn’t name a new item after what it starts with', async () => {
  const items = { type: 'object', properties: { side: { type: 'string', default: 'starboard' } } } as const
  const { user } = show({ properties: { antennas: { type: 'array', title: 'Antennas', items } } }, {})
  await user.click(screen.getByRole('button', { name: 'Add to Antennas' }))
  expect(screen.getByRole('button', { name: 'Item 1' })).toBeTruthy()
})

it.each([
  [newUserSchema, explainUser, { userId: 'a/b', password: 'x', type: 'admin' }, /without slashes/],
  [newUserSchema, explainUser, { userId: 'new', password: 'x', type: 'admin' }, /other than “new”/],
  [newUserSchema, explainUser, { userId: 'New', password: 'x', type: 'admin' }, /other than “new”/],
  [newUserSchema, explainUser, { userId: 'NEW', password: 'x', type: 'admin' }, /other than “new”/],
  [connectionSchema([]), explainConnection, { id: 'my gps', type: 'SignalK' }, /without spaces or dots/]
])('says what a name can’t have in words, not as a rule', async (form, transformErrors, entered, says) => {
  const { onSave, user } = show(form, entered, { transformErrors, saveLabel: 'Save' })
  await user.click(save())
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toContainEqual(expect.stringMatching(says))
  expect(screen.queryByText(/pattern/)).toBeNull()
})

it.each([
  [
    'its own words in a form of ours',
    newUserSchema,
    explainUser,
    { type: 'admin' },
    ['Enter a username', 'Enter a password']
  ],
  ['no more than that it’s required in a plugin’s', schema, undefined, {}, ['Required']],
  [
    'only what is wrong when a choice brings up more settings',
    connectionSchema([]),
    explainConnection,
    { id: 'gps', type: 'SignalK', kind: 'ws' },
    ['Enter an address']
  ]
])('says %s when a setting is empty', async (_, form, transformErrors, entered, says) => {
  const { onSave, user } = show(form, entered, { transformErrors, saveLabel: 'Add' })
  expect(screen.getByText('Not added yet')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(says)
})

it('still says what is wrong when a choice no longer fits the one before it', async () => {
  // What is left after choosing a serial port for NMEA 0183, and then NMEA 2000, which has no such method.
  const { onSave, user } = show(
    connectionSchema([]),
    { id: 'gps', type: 'NMEA2000', kind: 'serial', device: '/dev/ttyUSB0' },
    { transformErrors: explainConnection, saveLabel: 'Add' }
  )
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(onSave).not.toHaveBeenCalled()
  const row = screen.getByText('Connection method').closest('.flex')!.parentElement!
  expect(screen.getAllByRole('alert').map((alert) => [row.contains(alert), alert.textContent])).toEqual([
    [true, 'Choose one from the list']
  ])
})

it('tells the items of a list apart when each brings up settings of its own', async () => {
  const mode = (name: string, needs: string) => ({
    properties: { mode: { const: name }, [needs]: { type: 'string' } },
    required: [needs]
  })
  const { user } = show(
    {
      type: 'object',
      properties: {
        ports: {
          type: 'array',
          items: {
            type: 'object',
            properties: { mode: { type: 'string', enum: ['tcp', 'serial'] } },
            dependencies: { mode: { oneOf: [mode('tcp', 'host'), mode('serial', 'device')] } }
          }
        }
      }
    } as RJSFSchema,
    { ports: [{ mode: 'tcp', host: 'here' }, { mode: 'serial' }] },
    { saveLabel: 'Add' }
  )
  await user.click(screen.getByRole('button', { name: 'tcp' }))
  await user.click(screen.getByRole('button', { name: 'serial' }))
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Required'])
  expect(document.activeElement?.id).toBe('root_ports_1_device')
})

it('goes to the setting that is wrong, not to one that another choice would bring up', async () => {
  const { user } = show(
    connectionSchema([]),
    { id: 'gps', type: 'SignalK', kind: 'ws' },
    { transformErrors: explainConnection, saveLabel: 'Add' }
  )
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(document.activeElement).toBe(screen.getByLabelText(/^Address/))
})

it('says what is wrong with a number that could also be a word', async () => {
  const either = { oneOf: [{ const: 'auto' }, { type: 'number', minimum: 0 }] }
  const { user } = show(
    { type: 'object', properties: { gain: either } } as RJSFSchema,
    { gain: -5 },
    { saveLabel: 'Add' }
  )
  await user.click(screen.getByRole('button', { name: 'Add' }))
  const says = screen.getAllByRole('alert').map((alert) => alert.textContent)
  expect(says.join()).toMatch(/must be >= 0/i)
  expect(says.join()).not.toMatch(/from the list/)
})

it('numbers an item by what the schema calls each one', () => {
  show(antennaSchema(['gps.GP']), { antennas: [{}] })
  expect(screen.getByRole('button', { name: 'Antenna 1' })).toBeTruthy()
})

it('doesn’t name an item after a password', async () => {
  const items = {
    type: 'object',
    properties: {
      side: { type: 'string', default: 'starboard' },
      login: { type: 'string', format: 'password' },
      authToken: { type: 'string' },
      pin: { type: 'string' }
    }
  } as const
  const antennas = [{ side: 'starboard', login: 'hunter2', authToken: 'abc123', pin: '1234', unlisted: 'hunter3' }]
  const uiSchema = { antennas: { items: { pin: { 'ui:widget': 'password' } } } }
  show({ properties: { antennas: { type: 'array', title: 'Antennas', items } } }, { antennas }, { uiSchema })
  expect(screen.getByRole('button', { name: 'Item 1' })).toBeTruthy()
  expect(screen.queryByText('hunter2')).toBeNull()
})

it('leaves the default timeout to Signal K when it has none set', async () => {
  const { onSave, user } = show(timeoutsSchema, timeouts.toForm({ options: {} }))
  await user.click(screen.getByRole('switch', { name: /Clear values/ }))
  await user.click(save())
  const { staleness } = timeouts.toServer(onSave.mock.lastCall![0], { options: {} })
  expect(staleness).toMatchObject({ enforceDataTimeouts: true })
  expect(staleness?.defaultTimeout).toBeUndefined()
})

it.each([
  ['a secret', { pin: '1234' }, 'Item 1'],
  ['text it doesn’t list', { wifiLabel: 'hunter2' }, 'Item 1'],
  ['its own text', { pin: '1234', host: 'pi.local' }, 'pi.local']
])('looks in the forms an item can choose between, and finds %s', (_, item, name) => {
  const properties = { pin: { type: 'string', format: 'password' }, host: { type: 'string' } } as const
  const items: RJSFSchema = { type: 'object', oneOf: [{ title: 'Remote', properties }] }
  show({ properties: { links: { type: 'array', title: 'Links', items } } }, { links: [item] })
  expect(screen.getByRole('button', { name })).toBeTruthy()
})

it('opens a closed group when something inside needs fixing', async () => {
  const group = (title: string): RJSFSchema => ({
    type: 'object',
    title,
    required: ['host'],
    properties: { host: { type: 'string', title: `${title} host` } }
  })
  const many = { properties: Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((t) => [t, group(t)])) }
  const values = { ...Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((t) => [t, { host: 'x' }])), G: {} }
  const { user } = show(many, values, {})
  expect(screen.queryByLabelText(/G host/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'A' }))
  await user.type(screen.getByLabelText(/A host/), 'y')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByLabelText(/G host/)).toBeTruthy()
})

it('opens the item of a list that needs fixing, however deep, each time it is saved', async () => {
  const hosts: RJSFSchema = {
    type: 'array',
    title: 'Hosts',
    items: {
      type: 'object',
      required: ['host'],
      properties: { label: { type: 'string', title: 'Label' }, host: { type: 'string', title: 'Host' } }
    }
  }
  const routes: RJSFSchema = {
    properties: { routes: { type: 'array', title: 'Routes', items: { type: 'object', properties: { hosts } } } }
  }
  const values = { routes: [{ hosts: [{ label: 'Bow', host: 'x' }, { label: 'Stern' }] }] }
  const { onSave, user } = show(routes, values, { isFirstTime: true })
  const save = () => user.click(screen.getByRole('button', { name: 'Save and enable' }))
  expect(screen.queryByRole('button', { name: 'Stern' })).toBeNull()
  await save()
  expect(document.activeElement).toBe(screen.getByLabelText(/^Host/))
  expect(screen.getByRole('button', { name: 'Stern', expanded: true })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Bow', expanded: false })).toBeTruthy()

  // Closed again without fixing it.
  await user.click(screen.getByRole('button', { name: 'Stern' }))
  expect(screen.queryByLabelText(/^Host/)).toBeNull()
  await save()
  expect(document.activeElement).toBe(screen.getByLabelText(/^Host/))
  await user.keyboard('y')
  await save()
  expect(onSave).toHaveBeenCalledOnce()
})

const nested = (label: string, host?: string) => ({ label, inner: host ? { host } : {} })
const nestedSchema = {
  properties: {
    note: { type: 'string', title: 'Note' },
    hosts: {
      type: 'array',
      title: 'Hosts',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', title: 'Label' },
          inner: {
            type: 'object',
            title: 'Inner',
            required: ['host'],
            properties: { host: { type: 'string', title: 'Host' } }
          }
        }
      }
    }
  }
} as RJSFSchema

it('opens nothing else when an item is removed after a mistake', async () => {
  const hosts = [nested('Bow'), nested('Stern', 'x'), nested('Mast', 'y')]
  const { user } = show(nestedSchema, { hosts }, { isFirstTime: true })
  await user.click(screen.getByRole('button', { name: 'Stern' }))
  await user.click(screen.getByRole('button', { name: 'Save and enable' }))
  await user.click(screen.getByRole('button', { name: 'Remove Bow' }))
  expect(screen.getByRole('button', { name: 'Inner', expanded: false })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Mast', expanded: false })).toBeTruthy()
})

it('leaves a group closed that someone closed, when choices arrive after a mistake', async () => {
  let arrive = () => {}
  function Late() {
    const [current, setCurrent] = useState(nestedSchema)
    arrive = () =>
      setCurrent({
        ...nestedSchema,
        properties: { ...nestedSchema.properties, port: { type: 'string', title: 'Port' } }
      })
    return (
      <SettingsForm
        schema={current}
        configuration={{ hosts: [nested('Bow')] }}
        isSaving={false}
        isFirstTime={true}
        onSave={vi.fn()}
      />
    )
  }
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Late /> }])} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Save and enable' }))
  expect(screen.getByRole('button', { name: 'Bow', expanded: true })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Bow' }))
  act(() => arrive())
  expect(screen.getByLabelText('Port')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Bow', expanded: false })).toBeTruthy()
  // It is still wrong, so opening it shows where.
  await user.click(screen.getByRole('button', { name: 'Bow' }))
  expect(screen.getByRole('button', { name: 'Inner', expanded: true })).toBeTruthy()
})

it('keeps showing where a mistake is while something else is edited', async () => {
  const { user } = show(nestedSchema, { hosts: [nested('Bow')] }, { isFirstTime: true })
  await user.click(screen.getByRole('button', { name: 'Save and enable' }))
  await user.type(screen.getByLabelText('Note'), 'x')
  await user.click(screen.getByRole('button', { name: 'Bow' }))
  await user.click(screen.getByRole('button', { name: 'Bow' }))
  expect(screen.getByLabelText(/^Host/)).toBeTruthy()
})

it('opens nothing that is right again after canceling', async () => {
  const { user } = show(nestedSchema, { hosts: [nested('Bow', 'x'), nested('Stern', 'y')] })
  await user.click(screen.getByRole('button', { name: 'Bow' }))
  await user.click(screen.getByRole('button', { name: 'Remove Bow' }))
  await user.click(screen.getByRole('button', { name: 'Stern' }))
  await user.click(screen.getByRole('button', { name: 'Inner' }))
  await user.clear(screen.getByLabelText(/^Host/))
  await user.click(save())
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Bow', expanded: false })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Stern', expanded: false })).toBeTruthy()
})

it('says what is wrong with a list whose name has a quote in it', async () => {
  const list = { type: 'array', title: 'Odd', minItems: 1, items: { type: 'string' } }
  const { onSave, user } = show({ properties: { 'a"b': list } } as RJSFSchema, {}, { isFirstTime: true })
  await user.click(screen.getByRole('button', { name: /^Remove/ }))
  await user.click(screen.getByRole('button', { name: 'Save and enable' }))
  expect(screen.getByRole('alert').textContent).toMatch(/fewer than 1/)
  expect(onSave).not.toHaveBeenCalled()
})

it('opens the closed group that holds the setting in the address', () => {
  Element.prototype.scrollIntoView = vi.fn()
  const group: RJSFSchema = { type: 'object', properties: { host: { type: 'string', title: 'Host' } } }
  show({ properties: Object.fromEntries([...'abcdefg'].map((name) => [name, group])) }, {}, {}, '/?setting=g_host')
  expect(document.activeElement?.contains(screen.getByLabelText('Host'))).toBe(true)
})

it('gives long forms a search when asked to', async () => {
  const properties = Object.fromEntries(
    Array.from({ length: 25 }, (_, i) => [`s${i}`, { type: 'string', title: `Setting ${i}` } as const])
  )
  const long: RJSFSchema = { properties: { ...properties, depth: { type: 'string', title: 'Keel depth' } } }
  const { user } = show(long, {}, { canSearch: true })
  await user.type(screen.getByLabelText('Search these settings'), 'keel')
  expect(
    screen
      .getAllByRole('textbox')
      .filter((e) => within(document.querySelector('form')!).queryAllByRole('textbox').includes(e))
  ).toHaveLength(1)
  expect(screen.getByLabelText('Keel depth')).toBeTruthy()
})

it('knows whether the defaults are enough to start', () => {
  expect(startingConfiguration(schema).isComplete).toBe(false)
  expect(startingConfiguration({ properties: { port: { type: 'number', default: 80 } } })).toEqual({
    configuration: { port: 80 },
    isComplete: true
  })
})

it('can be saved when the schema requires a setting it never describes', () => {
  // Anchor Alarm requires `radius` and `active`, which it sets itself.
  const given: RJSFSchema = { required: ['radius', 'name'], properties: { name: { type: 'string', default: 'Bow' } } }
  expect(startingConfiguration(given)).toEqual({ configuration: { name: 'Bow' }, isComplete: true })
  const required: RJSFSchema = { required: ['radius', 'name'], properties: { name: { type: 'string' } } }
  expect(startingConfiguration(required).isComplete).toBe(false)
})

it('can be saved when a list of choices is empty', () => {
  // Meshtastic only knows which nodes to offer once it has been running.
  const node = { type: 'object', properties: { node: { type: 'integer', oneOf: [] } } } satisfies RJSFSchema
  const given: RJSFSchema = { properties: { nodes: { type: 'array', items: node } } }
  expect(startingConfiguration(given)).toEqual({ configuration: { nodes: [] }, isComplete: true })
})

it('keeps what was typed when saving only asked something', async () => {
  const onSave = vi.fn(() => false as const)
  const form = (name: string) => (
    <SettingsForm schema={schema} configuration={{ name }} isSaving={false} isFirstTime={false} onSave={onSave} />
  )
  const router = (name: string) => createMemoryRouter([{ path: '/', element: form(name) }])
  const user = userEvent.setup()
  const { rerender } = render(<RouterProvider router={router('Bow')} />)
  await user.type(screen.getByLabelText(/^Name/), ' anchor')
  await user.click(save())
  expect(onSave).toHaveBeenCalled()
  rerender(<RouterProvider router={router('Stern')} />)
  expect(screen.getByLabelText(/^Name/)).toHaveProperty('value', 'Bow anchor')
})

it('says so when a required setting is left empty, and stops once it is filled in', async () => {
  const { user } = show({ ...schema, required: ['name', 'level'] }, {})
  const name = screen.getByLabelText('Name')
  const said = () => screen.queryAllByRole('alert').map((alert) => alert.textContent)
  expect(screen.queryByText(/required/i)).toBeNull()
  expect(name).toHaveProperty('required', true)
  await user.click(name)
  expect(said()).toEqual([])
  await user.tab()
  expect(said()).toEqual(['Required'])
  expect(name.getAttribute('aria-invalid')).toBe('true')
  expect(document.getElementById(name.getAttribute('aria-describedby')!)?.textContent).toBe('Required')
  await user.type(name, 'Bow')
  expect(said()).toEqual([])
  await user.clear(name)
  expect(said()).toEqual(['Required'])
})

it('says so once when the form is also saved, and forgets it when the change is canceled', async () => {
  const { onSave, user } = show(schema, { name: 'Bow' })
  await user.clear(screen.getByLabelText('Name'))
  await user.tab()
  await user.click(save())
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe('Required')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('alert')).toBeNull()
  await user.clear(screen.getByLabelText('Name'))
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([
  ['nothing', {}, 'Required'],
  ['something that isn’t a choice', { level: 'legacy' }, 'Choose one from the list']
])('says so when a required menu with %s is left, and not while it is open', async (_, saved, says) => {
  const { user } = show({ ...schema, required: ['level'] }, saved)
  const menu = screen.getByRole('combobox', { name: 'Level' })
  expect(menu.getAttribute('aria-required')).toBe('true')
  await user.click(menu)
  await screen.findByRole('option', { name: 'alarm' })
  await user.keyboard('{ArrowDown}{ArrowDown}')
  await user.hover(screen.getByRole('option', { name: 'alarm' }))
  expect(screen.queryByRole('alert')).toBeNull()
  await user.keyboard('{Escape}')
  expect((await screen.findByRole('alert')).textContent).toBe(says)
  await user.type(screen.getByLabelText('Name'), 'x')
  await user.click(await screen.findByRole('button', { name: /^Save/ }))
  expect(screen.getByRole('alert').textContent).toBe(says)
  expect(menu.getAttribute('aria-invalid')).toBe('true')
  await user.click(menu)
  await user.click(await screen.findByRole('option', { name: 'alarm' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps the error with its own item when a list changes', async () => {
  const { user } = show(
    {
      type: 'object',
      properties: {
        ports: {
          type: 'array',
          items: { type: 'object', required: ['host'], properties: { host: { type: 'string', title: 'Host' } } }
        }
      }
    },
    { ports: [{}, {}] }
  )
  for (const name of ['Item 1', 'Item 2']) await user.click(screen.getByRole('button', { name }))
  await user.click(screen.getAllByLabelText('Host')[0]!)
  await user.tab()
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Move Item 1' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Move down' }))
  expect(screen.getByRole('alert').id).toBe('root_ports_1_host-error')
  await user.click(screen.getByRole('button', { name: 'Remove Item 2' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('moves an item of a list with the arrow keys, and keeps the focus on its handle', async () => {
  const { user, onSave } = show(
    { type: 'object', properties: { hosts: { type: 'array', items: { type: 'string' } } } },
    { hosts: ['a', 'b', 'c'] }
  )
  const hosts = () => screen.getAllByRole('textbox').map((input) => (input as HTMLInputElement).value)
  screen.getByRole('button', { name: 'Move Item 3' }).focus()
  await user.keyboard('{ArrowUp}')
  expect(hosts()).toEqual(['a', 'c', 'b'])
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Item 2' }))
  await user.keyboard('{ArrowUp}{ArrowUp}')
  expect(hosts()).toEqual(['c', 'a', 'b'])
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Item 1' }))
  await user.keyboard('{ArrowDown}')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ hosts: ['a', 'c', 'b'] })
})

it('doesn’t move an item into the fixed part of a list', async () => {
  const { user } = show(
    {
      type: 'object',
      properties: { hosts: { type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'string' } } }
    },
    { hosts: ['x', 'a', 'b'] }
  )
  const hosts = () => screen.getAllByRole('textbox').map((input) => (input as HTMLInputElement).value)
  screen.getByRole('button', { name: 'Move Item 2' }).focus()
  await user.keyboard('{ArrowUp}')
  expect(hosts()).toEqual(['x', 'a', 'b'])
  await user.keyboard('{Enter}')
  expect((await screen.findByRole('menuitem', { name: 'Move up' })).getAttribute('aria-disabled')).toBe('true')
})

it('has no handle on a list of one, or on one that can’t be put in order', () => {
  show(
    {
      type: 'object',
      properties: {
        one: { type: 'array', items: { type: 'string' } },
        fixed: { type: 'array', items: { type: 'string' } }
      }
    },
    { one: ['a'], fixed: ['b', 'c'] },
    { uiSchema: { fixed: { 'ui:options': { orderable: false } } } }
  )
  expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()
})

it('says so for a setting with a dot in its name', async () => {
  const { user } = show({ required: ['gps.host'], properties: { 'gps.host': { type: 'string', title: 'Host' } } }, {})
  await user.click(screen.getByLabelText('Host'))
  await user.tab()
  expect(screen.getByRole('alert').textContent).toBe('Required')
})

it('says so for the keyboard after the mouse came up outside the window', async () => {
  const { user } = show(schema, {})
  await user.pointer({ keys: '[MouseLeft>]', target: screen.getByLabelText('Name') })
  await user.tab()
  expect((await screen.findByRole('alert')).textContent).toBe('Required')
})

it('uses the form’s own words for a setting in a group that a choice brought up', async () => {
  const { user } = show(
    connectionSchema([]),
    { id: 'gps', type: 'SignalK', kind: 'ws' },
    { transformErrors: explainConnection, saveLabel: 'Add' }
  )
  await user.click(screen.getByLabelText('Address'))
  await user.tab()
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Enter an address'])
})

it('waits for the mouse to come up before the page gets longer', async () => {
  const { user } = show(schema, {})
  await user.click(screen.getByLabelText('Name'))
  await user.pointer({ keys: '[MouseLeft>]', target: screen.getByLabelText('Radius') })
  expect(screen.queryByRole('alert')).toBeNull()
  await user.pointer({ keys: '[/MouseLeft]' })
  expect((await screen.findByRole('alert')).textContent).toBe('Required')
})

// The schemas below are parts of real plugins' schemas, named in docs/research/plugins-and-settings/plugin-settings-survey.md.

it('names a menu’s choices as the plugin does in enumNames', async () => {
  // signalk-cloud
  const dataToSend = {
    type: 'string',
    title: 'Data To Send',
    enum: ['nav', 'nav+environment', 'all'],
    enumNames: ['Navigation related data only', 'Navigation data and Environmental data', 'All Data'],
    default: 'nav+environment'
  }
  const { onSave, user } = show({ properties: { dataToSend } } as RJSFSchema, { dataToSend: 'nav' })
  const menu = screen.getByRole('combobox', { name: 'Data To Send' })
  expect(menu.textContent).toContain('Navigation related data only')
  await user.click(menu)
  await user.click(await screen.findByRole('option', { name: 'All Data' }))
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ dataToSend: 'all' })
})

it('names the choices to tick as the plugin does in enumNames', async () => {
  // signalk-stowage-mgmt
  const detailPageSections = {
    type: 'array',
    title: 'Item detail page sections',
    uniqueItems: true,
    items: { type: 'string', enum: ['placements', 'floorplan'], enumNames: ['Placements', 'Floorplan'] }
  }
  const { onSave, user } = show({ properties: { detailPageSections } } as RJSFSchema, { detailPageSections: [] })
  await user.click(screen.getByRole('checkbox', { name: 'Floorplan' }))
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ detailPageSections: ['floorplan'] })
})

it('draws a menu whose choices are constants and that has no type, as TypeBox writes one', async () => {
  // signalk-espos-manager
  const channel = {
    title: 'Update channel',
    default: 'stable',
    anyOf: [
      { const: 'stable', type: 'string' },
      { const: 'beta', type: 'string' }
    ]
  }
  const { onSave, user } = show({ properties: { channel } } as RJSFSchema, { channel: 'stable' }, { isPlugin: true })
  await user.click(screen.getByRole('combobox', { name: 'Update channel' }))
  await user.click(await screen.findByRole('option', { name: 'beta' }))
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ channel: 'beta' })
})

it('takes a default of null as no default, so a heading isn’t saved and an empty number can be', async () => {
  const { onSave, user } = show(
    {
      properties: {
        name: { type: 'string', title: 'Name' },
        // caveman-chartplotter
        pathChecks: {
          title: 'Path Checks',
          type: 'object',
          properties: {
            'navigation.position': { title: '❌ navigation.position', type: 'null', readOnly: true, default: null }
          }
        },
        // A number that is empty until someone sets it, as in @meri-imperiumi/signalk-reticulum.
        days: { type: 'number', title: 'Days', default: null }
      }
    } as RJSFSchema,
    {},
    { isPlugin: true }
  )
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  await user.type(await screen.findByLabelText('Name'), 'Bow')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ name: 'Bow' })
})

it('keeps each name with its value when the uiSchema puts the choices in another order', async () => {
  const dataToSend = { type: 'string', enum: ['nav', 'all'], enumNames: ['Navigation only', 'All data'] }
  const { onSave, user } = show(
    { properties: { dataToSend } } as RJSFSchema,
    { dataToSend: 'all' },
    { uiSchema: { dataToSend: { 'ui:enumOrder': ['all', 'nav'] } } }
  )
  await user.click(screen.getByRole('combobox', { name: 'dataToSend' }))
  await user.click(await screen.findByRole('option', { name: 'Navigation only' }))
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ dataToSend: 'nav' })
})

it('uses the names in the uiSchema over those in the schema', async () => {
  const dataToSend = { type: 'string', enum: ['nav', 'all'], enumNames: ['Navigation only', 'All data'] }
  const { user } = show(
    { properties: { dataToSend } } as RJSFSchema,
    { dataToSend: 'all' },
    { uiSchema: { dataToSend: { 'ui:enumNames': ['nav', 'Everything'] } } }
  )
  await user.click(screen.getByRole('combobox', { name: 'dataToSend' }))
  expect(await screen.findByRole('option', { name: 'nav' })).toBeTruthy()
  expect(screen.getByRole('option', { name: 'Everything' })).toBeTruthy()
})

it('keeps a default of null where the setting is required and can be null', () => {
  const schema: RJSFSchema = {
    required: ['limit', 'depth', 'status'],
    // A setting can be required by a condition and not by the list above.
    allOf: [{ if: { properties: { limit: { const: null } } }, then: { required: ['draft'] } }],
    properties: {
      draft: { type: ['number', 'null'], title: 'Draft', default: null },
      // None of its constants is null, so it can't start as null. It starts as the first of them.
      channel: { anyOf: [{ const: 'stable' }, { const: 'beta' }], title: 'Channel', default: null },
      limit: { type: ['number', 'null'], title: 'Limit', default: null },
      // How TypeBox writes a number that can be null.
      depth: { anyOf: [{ type: 'number' }, { type: 'null' }], title: 'Depth', default: null },
      status: { type: 'null', title: 'Status', default: null },
      // Not required, so it is left out, as the standard admin UI leaves it.
      offset: { type: ['number', 'null'], title: 'Offset', default: null },
      // Null isn't one of these, so it can't start as null.
      speeds: { type: 'array', default: [], items: { type: 'number', default: null } },
      unit: { anyOf: [{ type: 'number' }, { type: 'string' }], title: 'Unit', default: null }
    }
  }
  expect(startingConfiguration(schema)).toEqual({
    configuration: { draft: null, channel: 'stable', limit: null, depth: null, status: null, speeds: [] },
    isComplete: true
  })
  show(schema, undefined, { isPlugin: true })
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

it('leaves what a default holds as the plugin wrote it', () => {
  const { configuration } = startingConfiguration({
    properties: {
      // A setting can have the name of a keyword.
      default: { type: 'string', default: 'kept' },
      rules: { type: 'array', default: [{ default: null, anyOf: [{ const: 'x' }] }], items: { type: 'object' } }
    }
  })
  expect(configuration).toEqual({ default: 'kept', rules: [{ default: null, anyOf: [{ const: 'x' }] }] })
})

it('leaves a menu of titled choices not chosen, and saves none of them', async () => {
  const { onSave, user } = show(boatSchema, boatForm({ name: 'Wren' }))
  expect(screen.getByRole('combobox', { name: 'Ship type' }).textContent).toContain('Not set')
  expect(screen.getByRole('combobox', { name: 'Hull' }).textContent).toContain('Not set')
  await user.type(screen.getByLabelText('Name'), 'ch')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ name: 'Wrench' })
})

const titled = (more: object): RJSFSchema => ({
  type: 'string',
  title: 'Trigger',
  oneOf: [
    { const: 'subscription', title: 'When a path changes' },
    { const: 'interval', title: 'On a schedule' }
  ],
  ...more
})

it('asks for a required menu of titled choices before saving', async () => {
  const { onSave, user } = show(
    { required: ['trigger'], properties: { trigger: titled({}) } },
    {},
    { saveLabel: 'Save' }
  )
  expect(screen.getByRole('combobox', { name: 'Trigger' }).textContent).toContain('Not set')
  await user.click(save())
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getByText('Required')).toBeTruthy()
  await user.click(screen.getByRole('combobox', { name: 'Trigger' }))
  await user.click(await screen.findByRole('option', { name: 'On a schedule' }))
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ trigger: 'interval' })
})

it('starts a menu of titled choices at the default its schema gives', () => {
  show({ properties: { trigger: titled({ default: 'interval' }) } }, {})
  expect(screen.getByRole('combobox', { name: 'Trigger' }).textContent).toContain('On a schedule')
})

it('starts a new item of a list with its menus not chosen', async () => {
  const devices = { type: 'array', title: 'Devices', items: { type: 'object', properties: { trigger: titled({}) } } }
  const { onSave, user } = show({ properties: { devices } } as RJSFSchema, {})
  await user.click(screen.getByRole('button', { name: /^Add/ }))
  expect((await screen.findByRole('combobox', { name: 'Trigger' })).textContent).toContain('Not set')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ devices: [{}] })
})

it('starts a plugin’s menu of titled choices at the first, as the standard admin UI does', async () => {
  // signalk-einklabel-plugin
  const devices = { type: 'array', title: 'Devices', items: { type: 'object', properties: { trigger: titled({}) } } }
  const { onSave, user } = show({ properties: { devices } } as RJSFSchema, {}, { isPlugin: true })
  await user.click(screen.getByRole('button', { name: /^Add/ }))
  expect((await screen.findByRole('combobox', { name: 'Trigger' })).textContent).toContain('When a path changes')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ devices: [{ trigger: 'subscription' }] })
})

it('still starts a setting that can only be one value as that value', async () => {
  const kind = { type: 'string', title: 'Kind', const: 'serial' }
  const { onSave, user } = show({ properties: { kind, name: { type: 'string', title: 'Name' } } } as RJSFSchema, {})
  await user.type(screen.getByLabelText('Name'), 'Bow')
  await user.click(save())
  expect(onSave).toHaveBeenCalledWith({ kind: 'serial', name: 'Bow' })
})

it('keeps someone on the page when they follow a link in a description', () => {
  const places: unknown[] = []
  // jsdom has none.
  Element.prototype.scrollIntoView ??= () => {}
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    places.push(this)
  })
  const keys =
    '[Keys](#keys) come from [the service](https://example.com/keys "Needs an account").\n\n## Keys\n\nOne for each boat.'
  const group = (title: string) => ({ type: 'object' as const, title, description: keys, properties: {} })
  show({ type: 'object', description: keys, properties: { first: group('First'), second: group('Second') } }, {})
  const links = screen.getAllByRole('link', { name: 'Keys' })
  const headings = screen.getAllByRole('heading', { name: 'Keys' })
  expect(links.length).toBe(3)
  // False when the browser was kept from following it. Each leads to the heading beside it.
  for (const link of links) expect(fireEvent.click(link)).toBe(false)
  expect(places).toEqual(headings)
  for (const link of screen.getAllByRole('link', { name: 'the service' }))
    expect(['href', 'target', 'title'].map((each) => link.getAttribute(each))).toEqual([
      'https://example.com/keys',
      '_blank',
      'Needs an account'
    ])
  scrolled.mockRestore()
})
