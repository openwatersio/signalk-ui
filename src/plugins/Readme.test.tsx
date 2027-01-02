import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Readme from './Readme'

// jsdom has none.
beforeEach(() => void (Element.prototype.scrollIntoView ??= () => {}))
afterEach(() => void vi.restoreAllMocks())

it('keeps its pictures on the page when the page around it draws again', () => {
  const text = '![Chart](docs/chart.png)\n\n[More](docs/more.md)'
  const website = 'https://github.com/someone/thing'
  const Around = ({ tick }: { tick: number }) => (
    <div data-tick={tick}>
      <Readme text={text} website={website} />
    </div>
  )
  const { rerender } = render(<Around tick={1} />)
  const picture = screen.getByRole('img', { name: 'Chart' })
  expect(picture.getAttribute('src')).toBe('https://raw.githubusercontent.com/someone/thing/HEAD/docs/chart.png')
  rerender(<Around tick={2} />)
  expect(screen.getByRole('img', { name: 'Chart' })).toBe(picture)
})

it('keeps them when only the text changes', () => {
  const { rerender } = render(<Readme text={'![Chart](https://example.com/a.png)'} />)
  const picture = screen.getByRole('img', { name: 'Chart' })
  rerender(<Readme text={'![Chart](https://example.com/a.png)\n\nMore.'} />)
  expect(screen.getByRole('img', { name: 'Chart' })).toBe(picture)
})

it.each([
  ['install', 'Install'],
  ['Install', 'Install'],
  ['set-it-up--run-it', 'Set it up & run it'],
  ['-wiring', '🔌 Wiring'],
  ['%C3%A4nderungen', 'Änderungen'],
  ['Änderungen', 'Änderungen'],
  ['the-title-1', 'The title'],
  ['notes-1', 'Notes', 1],
  ['by-hand', 'Placed by the author'],
  ['by-name', 'Named the old way'],
  ['50%25', undefined],
  ['', undefined]
])('scrolls a link to #%s to its place in the README', (link, text, nth = 0) => {
  const places: Element[] = []
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    places.push(this)
  })
  const { container } = render(
    <Readme
      text={`# The title

[Go](#${link})

## ⚓

## Install

## Set it up & run it

### 🔌 Wiring

## Änderungen

## The title

## Notes

<details><summary>More</summary>

## Notes

</details>

<p id="by-hand">Placed by the author</p>

<a name="by-name">Named the old way</a>`}
    />
  )
  const address = window.location.href
  const go = screen.getByRole('link', { name: 'Go' })
  expect(go.getAttribute('target')).toBeNull()
  // False when the browser was kept from following it.
  expect(fireEvent.click(go)).toBe(false)
  const place = text ? screen.getAllByText(text)[nth]! : container.querySelector('.readme')!
  expect(places).toEqual([place])
  expect(document.activeElement).toBe(place)
  expect(place.closest('details')?.open).not.toBe(false)
  expect(window.location.href).toBe(address)
})

it('leads to the place of the title it doesn’t show, and back from a footnote', () => {
  const places: string[] = []
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    places.push(this.id)
  })
  render(<Readme text={'Hello.\n\n# Plugin\n\n[Go](#plugin) and so on[^é].\n\n[^é]: Really.'} />)
  for (const name of ['Go', '1', '↩']) fireEvent.click(screen.getByRole('link', { name }))
  expect(places).toEqual([
    'user-content-plugin',
    'user-content-user-content-fn-%C3%A9',
    'user-content-user-content-fnref-%C3%A9'
  ])
})

it('shows every heading but the title, which the page already has', () => {
  const text = '<div align="center"><h1>Plugin</h1></div>\n\n# Install\n\n## By hand\n\n# Use'
  const shown = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
  const { rerender } = render(<Readme text={text} />)
  expect(shown()).toEqual(['Install', 'By hand', 'Use'])
  rerender(<Readme text={text} keepsTitles />)
  expect(shown()).toEqual(['Plugin', 'Install', 'By hand', 'Use'])
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  rerender(<Readme text={'## Before you start\n\n# Disconnect the power'} />)
  expect(shown()).toEqual(['Before you start', 'Disconnect the power'])
})
