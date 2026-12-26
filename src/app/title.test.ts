import { expect, it } from 'vitest'
import { titleOf } from './title'

it('puts the page before the name of the UI', () => expect(titleOf('Connections')).toBe('Connections · Signal K'))
it('is the name of the UI alone while a page has no name', () => expect(titleOf(undefined)).toBe('Signal K'))
it('doesn’t name Signal K twice', () => expect(titleOf('Sign in to Signal K')).toBe('Sign in to Signal K'))
