import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'
import type { ServerPlugin } from '@/server/types'
import { useTurnOn } from './useTurnOn'

const sent = vi.fn()
afterEach(() => {
  sent.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function turnOn(plugin: { schema: object; data?: unknown }) {
  vi.stubGlobal('fetch', (_url: string, { body }: RequestInit) => {
    sent(JSON.parse(body as string))
    return Promise.resolve(Response.json({}))
  })
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useTurnOn({ id: 'tides', name: 'Tides', ...plugin } as ServerPlugin), { wrapper })
  act(() => result.current.set(true))
}

const NEEDS_A_PORT = { type: 'object', required: ['port'], properties: { port: { type: 'string', title: 'Port' } } }
const HAS_A_DEFAULT = { type: 'object', properties: { port: { type: 'string', title: 'Port', default: 'ttyUSB0' } } }

// The server answers with null where a plugin saved that, and with nothing for none at all.
it.each([{ enabled: false, configuration: null }, { enabled: false }, undefined])(
  'asks for the settings first when %j has none and some are needed',
  async (data) => {
    const said = vi.spyOn(toast, 'error')
    turnOn({ schema: NEEDS_A_PORT, data })
    await waitFor(() => expect(said).toHaveBeenCalledWith('Fill in the settings first', expect.anything()))
    expect(sent).not.toHaveBeenCalled()
  }
)

it('starts one whose settings were saved empty with the defaults', async () => {
  turnOn({ schema: HAS_A_DEFAULT, data: { enabled: false, configuration: null } })
  await waitFor(() => expect(sent).toHaveBeenCalledWith({ enabled: true, configuration: { port: 'ttyUSB0' } }))
})

it('keeps the settings of one that has some', async () => {
  turnOn({ schema: NEEDS_A_PORT, data: { enabled: false, configuration: { port: 'ttyS1' } } })
  await waitFor(() => expect(sent).toHaveBeenCalledWith({ enabled: true, configuration: { port: 'ttyS1' } }))
})
