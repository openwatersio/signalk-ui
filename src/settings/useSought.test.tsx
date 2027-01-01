import { StrictMode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSought } from './useSought'

let resize: Set<() => void>
const scrolled = vi.fn()

beforeEach(() => {
  resize = new Set()
  scrolled.mockClear()
  Element.prototype.scrollIntoView = scrolled
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private changed: () => void) {}
      observe = () => resize.add(this.changed)
      disconnect = () => resize.delete(this.changed)
    }
  )
})
afterEach(() => vi.unstubAllGlobals())

function Setting({ id }: { id: string }) {
  const { className: _, ...sought } = useSought(id, true)
  return <div {...sought}>The setting</div>
}

/** A visit is known by its address, so each test asks for a setting of its own. */
const open = (id: string) =>
  render(
    <StrictMode>
      <MemoryRouter>
        <main>
          <div>
            <Setting id={id} />
            <button>Other</button>
          </div>
        </main>
      </MemoryRouter>
    </StrictMode>
  )

it('goes to the setting again each time the page changes size', () => {
  open('stays')
  expect(document.activeElement).toBe(screen.getByText('The setting'))
  expect(scrolled).toHaveBeenCalledTimes(1)
  // Coming back from another window.
  fireEvent.focusIn(screen.getByText('The setting'))
  for (const changed of resize) changed()
  expect(scrolled).toHaveBeenCalledTimes(2)
})

it.each(['wheel', 'touchStart', 'pointerDown', 'keyDown', 'focusIn'] as const)('stops at a %s', (type) => {
  open(type)
  expect(resize.size).toBe(1)
  fireEvent[type](screen.getByText('Other'))
  expect(resize.size).toBe(0)
})
