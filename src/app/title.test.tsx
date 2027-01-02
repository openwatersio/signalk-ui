import { expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { nameUnder, titleOf, useTitle } from './title'

it('puts the page before the name of the UI', () => expect(titleOf('Connections')).toBe('Connections · Signal K'))
it('is the name of the UI alone while a page has no name', () => expect(titleOf(undefined)).toBe('Signal K'))
it('doesn’t name Signal K twice', () => expect(titleOf('Sign in to Signal K')).toBe('Sign in to Signal K'))
it('keeps the name of the UI after a name that only starts like it', () => {
  expect(titleOf('Signal Kite')).toBe('Signal Kite · Signal K')
  expect(titleOf('Signal K Logbook')).toBe('Signal K Logbook · Signal K')
})
it('takes a name that isn’t text for no name', () => expect(titleOf(23 as unknown as string)).toBe('Signal K'))
it('names whose page it is after a heading that many things have', () => {
  expect(titleOf(nameUnder('Versions', 'UDP NMEA0183 Sender'))).toBe('Versions · UDP NMEA0183 Sender · Signal K')
  expect(titleOf(nameUnder('Versions', undefined))).toBe('Versions · Signal K')
  // A name that ends in the UI's own isn't followed by it again, here as anywhere.
  expect(titleOf(nameUnder('Checks', 'NMEA 2000 to Signal K'))).toBe('Checks · NMEA 2000 to Signal K')
})

function Named({ name }: { name?: string }) {
  useTitle(name)
  return null
}

it('goes back to the page’s name when what covered it leaves', () => {
  const both = (isCovered: boolean, name = 'Source priority') => (
    <>
      <Named name={name} />
      {isCovered && <Named name="Sign in to save your changes" />}
    </>
  )
  const { rerender, unmount } = render(both(false))
  expect(document.title).toBe('Source priority · Signal K')
  rerender(both(true))
  expect(document.title).toBe('Sign in to save your changes · Signal K')
  // The page under it can change its name without taking the tab back.
  rerender(both(true, 'Data timeouts'))
  expect(document.title).toBe('Sign in to save your changes · Signal K')
  rerender(both(false, 'Data timeouts'))
  expect(document.title).toBe('Data timeouts · Signal K')
  unmount()
  expect(document.title).toBe('Signal K')
})
