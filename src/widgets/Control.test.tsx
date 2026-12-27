import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { Item } from '@/data/model'
import { queries } from '@/server/queries'
import type { LoginStatus } from '@/server/types'
import { REPORT_WAIT_MS } from './Control'
import { describe as say, Preview, Widget } from './Widget'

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
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const { value, source } = JSON.parse(init.body as string) as { value: unknown; source?: string }
    writes.push(source ? [url, value, source] : value)
    return answer()
  })
  vi.spyOn(toast, 'error').mockImplementation(() => '')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A switch on a tile, as someone signed in sees it. Its value is changed as the boat would. */
function draw(item: Partial<Item>, login: object = ADMIN) {
  const client = signedIn(login)
  const tile = (now: Partial<Item>) => (
    <QueryClientProvider client={client}>
      <Widget item={WIDGET} context={contextOf(now)} />
    </QueryClientProvider>
  )
  const { rerender } = render(tile(item))
  return { control: screen.getByRole('switch'), report: (now: Partial<Item>) => rerender(tile(now)) }
}
function signedIn(login: object = ADMIN) {
  const client = new QueryClient()
  client.setQueryData(queries.login.queryKey, login as LoginStatus)
  return client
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

  it('is said as how it stands, and opens its value', () => {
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

  it('waits for the boat to report what was asked, and takes no second touch until then', async () => {
    const { control, report } = draw({ value: false })
    await press(control)
    // The write worked, and the report of it hasn't reached the page.
    expect(control.getAttribute('aria-busy')).toBe('true')
    expect(control.getAttribute('aria-checked')).toBe('false')
    await press(control)
    expect(writes).toEqual([true])
    report({ value: true })
    expect(control.getAttribute('aria-busy')).toBeNull()
    expect(control.getAttribute('aria-checked')).toBe('true')
  })

  it('moves at once when it is touched, and goes back when the write fails', async () => {
    let finish!: (reply: Response) => void
    answer = () => new Promise((resolve) => (finish = resolve))
    const { control } = draw({ value: false })
    expect(control.dataset.shows).toBe('off')
    await press(control)
    expect(control.dataset.shows).toBe('on')
    screen.getByText('On')
    // A screen reader is told what the boat reports.
    expect(control.getAttribute('aria-checked')).toBe('false')
    await act(async () => finish(new Response(JSON.stringify({ message: 'No' }), { status: 502 })))
    expect(control.dataset.shows).toBe('off')
    screen.getByText('Off')
  })

  it('stops waiting for something that never reports the change', async () => {
    vi.useFakeTimers()
    try {
      const { control } = draw({ value: false })
      await press(control)
      await act(() => vi.advanceTimersByTimeAsync(REPORT_WAIT_MS - 1))
      expect(control.getAttribute('aria-busy')).toBe('true')
      await act(() => vi.advanceTimersByTimeAsync(1))
      expect(control.getAttribute('aria-busy')).toBeNull()
      expect(control.getAttribute('aria-checked')).toBe('false')
      expect(control.dataset.shows).toBe('off')
    } finally {
      vi.useRealTimers()
    }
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

  it('says that a write failed after the server stopped hearing the value', async () => {
    let finish!: (reply: Response) => void
    answer = () => new Promise((resolve) => (finish = resolve))
    const { control, report } = draw({ value: true })
    await press(control)
    report({ value: null, timedOut: true, lastValue: true })
    // A value going quiet is no answer to what was asked.
    expect(control.getAttribute('aria-busy')).toBe('true')
    await press(control)
    expect(writes).toEqual([false])
    await act(async () =>
      finish(new Response(JSON.stringify({ message: 'The relay did not answer' }), { status: 502 }))
    )
    expect(toast.error).toHaveBeenCalledWith('Couldn’t change it', { description: 'The relay did not answer' })
  })

  it('shows the source someone chose for it, and leaves Signal K to say what takes the write', async () => {
    const item = { ...WIDGET, paths: { value: { path: PATH, source: 'relayB' } } }
    const context = contextOf({ value: true, values: { relayA: { value: true }, relayB: { value: false } } })
    render(
      <QueryClientProvider client={signedIn()}>
        <Widget item={item} context={context} />
      </QueryClientProvider>
    )
    const control = screen.getByRole('switch')
    expect(control.getAttribute('aria-checked')).toBe('false')
    await press(control)
    expect(writes).toEqual([true])
  })

  it('can’t be used by someone who may only read', async () => {
    const { control } = draw({ value: false }, { ...ADMIN, userLevel: 'readonly' })
    expect(control.getAttribute('aria-disabled')).toBe('true')
    await press(control)
    expect(writes).toEqual([])
  })

  it.each([
    ['nothing takes a write to it any more', { value: false, meta: { supportsPut: false } }],
    ['Signal K never said anything takes a write to it', { value: false, meta: {} }],
    ['it reports something that is neither on nor off', { value: 3 }],
    ['it reports no value', { value: null }]
  ])('can’t be used when %s', async (_, item) => {
    const { control } = draw(item)
    expect(control.getAttribute('aria-disabled')).toBe('true')
    await press(control)
    expect(writes).toEqual([])
  })

  it('can’t be used before the boat reports its path', async () => {
    render(
      <QueryClientProvider client={signedIn()}>
        <Widget item={WIDGET} context={{ byPath: new Map() }} />
      </QueryClientProvider>
    )
    const control = screen.getByRole('switch')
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

  it('can’t be reached in a picture of the widget, by a key either', () => {
    const { container } = render(
      <QueryClientProvider client={signedIn()}>
        <Preview item={WIDGET} context={contextOf({ value: false })} size="2x1" />
      </QueryClientProvider>
    )
    expect(container.querySelector('[role=switch]')!.closest('[inert]')).not.toBeNull()
  })

  it('keeps a touch from the tile around it, which opens the value', async () => {
    const opened = vi.fn()
    render(
      <QueryClientProvider client={signedIn()}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stands in for Home's tile */}
        <div onClick={opened}>
          <Widget item={WIDGET} context={contextOf({ value: false })} />
        </div>
      </QueryClientProvider>
    )
    await press(screen.getByRole('switch'))
    expect(opened).not.toHaveBeenCalled()
    expect(writes).toEqual([true])
  })

  it('leaves a touch to the tile while tiles are arranged', async () => {
    const arranged = vi.fn()
    render(
      <QueryClientProvider client={signedIn()}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stands in for Home's tile */}
        <div aria-haspopup="menu" onClick={arranged}>
          <Widget item={WIDGET} context={contextOf({ value: false })} />
        </div>
      </QueryClientProvider>
    )
    await press(screen.getByRole('switch'))
    expect(arranged).toHaveBeenCalled()
    expect(writes).toEqual([])
  })

  describe('whose value the server stopped hearing', () => {
    it('says so, stays where the server says it last was, and writes the other value', async () => {
      const { control } = draw({ value: null, timedOut: true, lastValue: true })
      expect(screen.getByText('Not heard lately').id).toBe(control.getAttribute('aria-describedby'))
      expect(control.getAttribute('aria-checked')).toBe('true')
      await press(control)
      expect(writes).toEqual([false])
    })

    it('goes on waiting when what it last was is what was asked', async () => {
      const { control, report } = draw({ value: true })
      await press(control)
      report({ value: null, timedOut: true, lastValue: false })
      expect(control.getAttribute('aria-busy')).toBe('true')
      report({ value: false })
      expect(control.getAttribute('aria-busy')).toBeNull()
    })

    it('is said as not heard, whatever it last was', () => {
      expect(say(WIDGET, contextOf({ value: null, timedOut: true, lastValue: true })).text).toBe('Not heard lately')
    })

    it('can’t be used when it last was neither on nor off', async () => {
      const { control } = draw({ value: null, timedOut: true, lastValue: 1 })
      expect(control.getAttribute('aria-disabled')).toBe('true')
      await press(control)
      expect(writes).toEqual([])
    })

    it.each([undefined, null])('turns off when the server says it last was %s', async (lastValue) => {
      const { control } = draw({ value: null, timedOut: true, lastValue })
      expect(control.getAttribute('aria-disabled')).toBeNull()
      await press(control)
      expect(writes).toEqual([false])
    })
  })

  it('forgets what it asked of one path when it is set to another', async () => {
    const other = 'electrical.switches.windlass.state'
    const client = signedIn()
    const tile = (path: string) => (
      <QueryClientProvider client={client}>
        <Widget
          item={{ ...WIDGET, paths: { value: { path } } }}
          context={{
            byPath: new Map(
              [PATH, other].map((each) => [
                each,
                { path: each, value: false, values: {}, meta: { supportsPut: true } } as Item
              ])
            )
          }}
        />
      </QueryClientProvider>
    )
    const { rerender } = render(tile(PATH))
    await press(screen.getByRole('switch'))
    expect(screen.getByRole('switch').getAttribute('aria-busy')).toBe('true')
    rerender(tile(other))
    expect(screen.getByRole('switch').getAttribute('aria-busy')).toBeNull()
  })
})
