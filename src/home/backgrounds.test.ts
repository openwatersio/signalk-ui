// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Look } from '@/app/look'
import contract from '../../test/contract/backgrounds.json'
import {
  conditionsFor,
  dimFor,
  isDark,
  photoFor,
  pick,
  readingsFrom,
  type Answers,
  type Conditions,
  type Photo
} from './backgrounds'
import type { Background } from './layout'

/** The cases are for a device that keeps the same day as Greenwich, and this one may not. */
const timeOf = (now: string) => Date.parse(now) + new Date(now).getTimezoneOffset() * 60_000

describe('conditionsFor', () => {
  it.each(contract.conditions)('$name', ({ now, expected, ...answers }) => {
    const at = Date.parse(now)
    expect(conditionsFor(readingsFrom(answers as Answers, at), at)).toEqual(expected)
  })
})

describe('photoFor', () => {
  it.each(contract.shown)('$name', ({ photos, choice, conditions, now, expected, ...more }) => {
    const { skipped, canFetch } = more as { skipped?: number; canFetch?: boolean }
    const found = photoFor(
      photos as Photo[],
      choice as Background,
      conditions as Conditions,
      timeOf(now),
      skipped,
      canFetch
    )
    expect(found ? { id: found.photo.id, isChosen: found.isChosen } : null).toEqual(expected)
  })

  it('shows every photo that fits once, in as many days', () => {
    const { photos } = contract.shown[1]!
    const days = [0, 1, 2].map((day) => pick(photos as Photo[], { sky: 'clear' }, day * 86_400_000)?.id)
    expect(days.sort()).toEqual([1, 3, 4])
  })
})

describe('after dark', () => {
  it.each(contract.dims)('$name', ({ light, look, brightness, expected }) => {
    const dim = isDark(light as Conditions['light'], look as Look) ? dimFor({ brightness }) : 0
    expect(dim).toBeCloseTo(expected)
  })
})
