import { expect, it } from 'vitest'
import { notesIn, sectionAt } from './player'

const SECONDS = Array.from({ length: 121 }, (_, i) => i)
const busy = (alarm: Parameters<typeof sectionAt>[0], seconds: number) => {
  const { bars, pace } = sectionAt(alarm, seconds)
  return bars.reduce((sum, bar) => sum + notesIn(bar).length / (bar.lead!.split(' ').length * pace), 0) / bars.length
}

it('builds an alarm as it goes on, and never eases off', () => {
  for (const alarm of ['alarm', 'urgent'] as const)
    for (const second of SECONDS.slice(1)) expect(busy(alarm, second)).toBeGreaterThanOrEqual(busy(alarm, second - 1))
  expect(busy('emergency', 0)).toBeGreaterThan(busy('urgent', 120))
})

it('keeps an alarm that has not climbed below one that has', () => {
  expect(busy('alarm', 600)).toBeLessThan(busy('urgent', 0))
})

it('plays notes that exist, in parts of the same length', () => {
  const sections = [
    ...SECONDS.map((second) => sectionAt('alarm', second)),
    ...SECONDS.map((s) => sectionAt('urgent', s))
  ]
  for (const { bars } of [...sections, sectionAt('emergency', 0)])
    for (const bar of bars) {
      expect(new Set(Object.values(bar).map((part) => part.split(' ').length)).size).toBe(1)
      for (const { pitch } of notesIn(bar)) expect(pitch).toBeGreaterThan(100)
    }
})
