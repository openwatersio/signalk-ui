import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ServerPlugin } from '@/server/types'
import { PluginSettings } from './PluginSettings'

vi.mock('./SettingsForm', () => ({
  default: () => {
    throw new Error('no such type')
  }
}))

const plugin = {
  id: 'reporter',
  name: 'Reporter',
  schema: { type: 'object', properties: { rate: { type: 'number', title: 'Rate' } } },
  data: { enabled: true, configuration: { rate: 60 } }
} as unknown as ServerPlugin

afterEach(() => void vi.restoreAllMocks())

it('says so when the settings can’t be drawn, and leaves the error in the console', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PluginSettings plugin={plugin} />
    </QueryClientProvider>
  )
  await screen.findByText('These settings can’t be shown here')
  expect(logged.mock.calls.flat().some((said) => said instanceof Error && said.message === 'no such type')).toBe(true)
})
