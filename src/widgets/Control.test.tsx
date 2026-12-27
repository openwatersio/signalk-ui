import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { Item } from '@/data/model'
import { queries } from '@/server/queries'
import type { LoginStatus } from '@/server/types'
import { Switch } from './Control'
import { layOut } from './fields'
import { slotData } from './slots'
import { describe as say, Widget } from './Widget'

const PATH = 'electrical.switches.anchorLight.state'
const ADMIN = { status: 'loggedIn', authenticationRequired: true, userLevel: 'admin' }
const done = () =>
  new Response(JSON.stringify({ state: 'COMPLETED', statusCode: 200 }), {
    headers: { 'Content-Type': 'application/json' }
  })
const contextOf = (item: Partial<Item>) => ({
  byPath: new Map([[PATH, { path: PATH, values: {}, meta: { supportsPut: true }, ...item } as Item]])
})
const WIDGET = { type: 'widget', id: 'w', widget: 'switch', size: '2x1', paths: { value: { path: PATH } } } as const

let writes: unknown[]
let answer: () => Promise<Response>
beforeEach(() => {
  writes = []
  answer = async () => done()
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    writes.push((JSON.parse(init.body as string) as { value: unknown }).value)
    return answer()
  })
  vi.spyOn(toast, 'error').mockImplementation(() => '')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A switch on a tile, as someone signed in sees it. Its value is changed as the boat would. */
function draw(item: Partial<Item>, login: object | undefined = ADMIN) {
  const client = new QueryClient()
  if (login) client.setQueryData(queries.login.queryKey, login as LoginStatus)
  const tile = (now: Partial<Item>) => (
    <QueryClientProvider client={client}>
      <Widget item={WIDGET} context={contextOf(now)} />
    </QueryClientProvider>
  )
  const { rerender } = render(tile(item))
  return { control: screen.getByRole('switch'), report: (now: Partial<Item>) => rerender(tile(now)) }
}
const press = (control: HTMLElement) => act(async () => void fireEvent.click(control))

describe('a switch', () => {
  it('shows what the boat reports, in a word and in where it stands', () => {
    const { control, report } = draw({ value: true })
    expect(control.getAttribute('aria-checked')).toBe('true')
    screen.getByText('On')
    report({ value: false })
    expect(control.getAttribute('aria-checked')).toBe('false')
    screen.getByText('Off')
  })

  it('is said as its name and how it stands', () => {
    expect(say(WIDGET, contextOf({ value: true }))).toMatchObject({ text: 'On', opens: { path: PATH } })
    expect(say(WIDGET, contextOf({ value: false })).text).toBe('Off')
  })

  it('writes the other value, and says nothing when that works', async () => {
    const { control, report } = draw({ value: false })
    await press(control)
    expect(writes).toEqual([true])
    report({ value: true })
    await press(control)
    expect(writes).toEqual([true, false])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows what the boat reports until the value changes, and takes no second touch', async () => {
    let finish = (_: Response) => {}
    answer = () => new Promise((resolve) => (finish = resolve))
    const { control, report } = draw({ value: false })
    await press(control)
    expect(control.getAttribute('aria-busy')).toBe('true')
    expect(control.getAttribute('aria-checked')).toBe('false')
    await press(control)
    expect(writes).toEqual([true])
    report({ value: true })
    expect(control.getAttribute('aria-busy')).toBeNull()
    expect(control.getAttribute('aria-checked')).toBe('true')
    await act(async () => finish(done()))
  })

  it('stops waiting when the write is over, whatever the boat then reports', async () => {
    const { control } = draw({ value: false })
    await press(control)
    expect(control.getAttribute('aria-busy')).toBeNull()
    expect(control.getAttribute('aria-checked')).toBe('false')
  })

  it('says why a write failed, in Signal K’s words', async () => {
    answer = async () =>
      new Response(JSON.stringify({ statusCode: 405, message: `PUT not supported for ${PATH}` }), { status: 405 })
    const { control } = draw({ value: false })
    await press(control)
    expect(toast.error).toHaveBeenCalledWith('Couldn’t change it', { description: `PUT not supported for ${PATH}` })
    expect(control.getAttribute('aria-busy')).toBeNull()
    expect(control.getAttribute('aria-checked')).toBe('false')
  })

  it('can’t be used by someone who may only read', async () => {
    const { control } = draw({ value: false }, { ...ADMIN, userLevel: 'readonly' })
    expect(control.getAttribute('aria-disabled')).toBe('true')
    await press(control)
    expect(writes).toEqual([])
  })

  it('is a picture where there is no server to write to', async () => {
    render(<Widget item={WIDGET} context={contextOf({ value: true })} />)
    const control = screen.getByRole('switch')
    expect(control.getAttribute('aria-disabled')).toBeNull()
    await press(control)
    expect(writes).toEqual([])
  })

  it('keeps a touch from the tile around it, which opens the value', async () => {
    const client = new QueryClient()
    client.setQueryData(queries.login.queryKey, ADMIN as LoginStatus)
    const opened = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <a href="#" onClick={opened}>
          <Widget item={WIDGET} context={contextOf({ value: false })} />
        </a>
      </QueryClientProvider>
    )
    await press(screen.getByRole('switch'))
    expect(opened).not.toHaveBeenCalled()
    expect(writes).toEqual([true])
  })

  it('leaves a touch to the tile while tiles are arranged', async () => {
    const client = new QueryClient()
    client.setQueryData(queries.login.queryKey, ADMIN as LoginStatus)
    const arranged = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <a href="#" role="button" aria-haspopup="menu" onClick={arranged}>
          <Widget item={WIDGET} context={contextOf({ value: false })} />
        </a>
      </QueryClientProvider>
    )
    await press(screen.getByRole('switch'))
    expect(arranged).toHaveBeenCalled()
    expect(writes).toEqual([])
  })

  describe('whose value the server stopped hearing', () => {
    it('says so, stays where it last was, and writes the other value', async () => {
      const { control, report } = draw({ value: true })
      report({ value: null, timedOut: true })
      screen.getByText('Not heard lately')
      expect(control.getAttribute('aria-checked')).toBe('true')
      await press(control)
      expect(writes).toEqual([false])
    })

    it('is neither on nor off when it was never heard here, and turns off', async () => {
      const { control } = draw({ value: null, timedOut: true })
      expect(control.getAttribute('aria-checked')).toBe('mixed')
      await press(control)
      expect(writes).toEqual([false])
    })
  })

  it('writes the two values its field names', async () => {
    const client = new QueryClient()
    client.setQueryData(queries.login.queryKey, ADMIN as LoginStatus)
    const part = layOut([{ id: 'value', show: 'switch', values: [0, 1] }], '2x1', new Set())!
    const draw = (value: number) => (
      <QueryClientProvider client={client}>
        <Switch
          part={(part.children as never[])[0]!}
          drawing={{
            slots: { value: slotData({ path: PATH }, contextOf({ value })) },
            options: {},
            size: '2x1',
            absent: new Set()
          }}
        />
      </QueryClientProvider>
    )
    const { rerender } = render(draw(0))
    const control = screen.getByRole('switch')
    expect(control.getAttribute('aria-checked')).toBe('false')
    await press(control)
    rerender(draw(1))
    expect(control.getAttribute('aria-checked')).toBe('true')
    await press(control)
    expect(writes).toEqual([1, 0])
  })
})
