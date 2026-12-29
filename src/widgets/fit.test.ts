import { describe, expect, it } from 'vitest'
import { cutBeforeEnd } from './fit'

describe('cutting a name before its last word', () => {
  const within = (letters: number) => (text: string) => text.length <= letters

  it('keeps the end, and as much of the start as fits', () => {
    expect(cutBeforeEnd('Fresh water 2', within(11))).toBe('Fresh wa… 2')
    expect(cutBeforeEnd('Fresh water port', within(12))).toBe('Fresh… port')
  })

  it('takes no notice of spaces at its ends', () => {
    expect(cutBeforeEnd(' Fresh water 2 ', within(11))).toBe('Fresh wa… 2')
  })

  it('leaves alone a name whose last word leaves no room for a start, or that is one word', () => {
    expect(cutBeforeEnd('Fresh water starboard', within(13))).toBeUndefined()
    expect(cutBeforeEnd('Starboard', within(5))).toBeUndefined()
  })
})
