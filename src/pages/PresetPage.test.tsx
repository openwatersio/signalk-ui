import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { Preset } from '@/data/unitPresets'
import { Editor } from './PresetPage'

const preset = (name: string, depth: string): Preset => ({
  version: '1.0.0',
  name,
  categories: { depth: { baseUnit: 'm', targetUnit: depth, displayFormat: '0.0' } }
})
const definitions = {
  m: { longName: 'meter', conversions: { foot: { symbol: 'foot', formula: '', inverseFormula: '' } } }
}
const list = {
  builtIn: [{ name: 'metric', displayName: 'Metric System' }],
  custom: [{ name: 'mine', displayName: 'Mine' }]
}

/** The editor, with a way to change the preset as a save elsewhere would. */
function show(start: Preset) {
  let serverSaves: (next: Preset) => void = () => {}
  function Harness() {
    const [current, setCurrent] = useState(start)
    serverSaves = setCurrent
    return <Editor id="mine" preset={current} list={list} definitions={definitions} />
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={createMemoryRouter([{ path: '/', element: <Harness /> }])} />
    </QueryClientProvider>
  )
  return { user: userEvent.setup(), serverSaves: (next: Preset) => act(() => serverSaves(next)) }
}
const name = () => screen.getByLabelText<HTMLInputElement>('Name')
const saveButton = () => screen.queryByRole('button', { name: 'Save' })

afterEach(() => vi.unstubAllGlobals())

it('takes a change saved elsewhere while nothing is being edited', () => {
  const { serverSaves } = show(preset('Mine', 'm'))
  serverSaves(preset('Ours', 'foot'))
  expect(name().value).toBe('Ours')
  expect(saveButton()).toBeNull()
})

it('keeps what’s being typed when a change is saved elsewhere', async () => {
  const { user, serverSaves } = show(preset('Mine', 'm'))
  await user.type(name(), ' too')
  serverSaves(preset('Ours', 'foot'))
  expect(name().value).toBe('Mine too')
  expect(saveButton()).not.toBeNull()
})

it('refuses another preset’s name', async () => {
  const { user } = show(preset('Mine', 'm'))
  await user.clear(name())
  await user.type(name(), 'Metric System')
  expect(screen.getByText('Another preset has this name')).toBeTruthy()
  expect(saveButton()).toHaveProperty('disabled', true)
})

it('is saved once saved, even with a space typed at the end', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{"success":true}'))
  )
  const { user } = show(preset('Mine', 'm'))
  await user.clear(name())
  await user.type(name(), 'Feet ')
  await user.click(saveButton()!)
  await vi.waitFor(() => expect(saveButton()).toBeNull())
  expect(name().value).toBe('Feet')
})

it('isn’t edited when its stored name ends in a space', () => {
  show(preset('Feet ', 'm'))
  expect(name().value).toBe('Feet')
  expect(saveButton()).toBeNull()
})

it('shows a change saved elsewhere while its own save was on the way', async () => {
  let answer: () => void = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      await held
      return new Response('{"success":true}')
    })
  )
  const { user, serverSaves } = show(preset('Mine', 'm'))
  await user.clear(name())
  await user.type(name(), 'Feet')
  await user.click(saveButton()!)
  serverSaves(preset('Theirs', 'foot'))
  await act(async () => answer())
  await vi.waitFor(() => expect(name().value).toBe('Theirs'))
  expect(saveButton()).toBeNull()
})
