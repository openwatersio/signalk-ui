import { describe, expect, it } from 'vitest'
import type { Size } from '@/home/model'
import { compose, type Composition, type Content, type Figure, type Value } from './compose'
import { CAP, MINUS, numberWidth, wordWidth } from './metrics'

const BOXES: Record<Size, { width: number; height: number }> = {
  '1x1': { width: 89, height: 75 },
  '2x1': { width: 205, height: 75 },
  '1x2': { width: 89, height: 199 },
  '2x2': { width: 205, height: 199 }
}
const value = (text: string, unit?: string, word?: string): Value => ({
  room: numberWidth(text.replace('-', '')),
  isSigned: text.startsWith('-'),
  unit,
  word
})
const battery = (...rest: Value[]): Content => ({
  lead: { ...value('82%'), show: 'level', hasScale: true },
  rest,
  lines: []
})
const engine = (...rest: Value[]): Content => ({
  lead: { ...value('1800', 'rpm'), show: 'gauge', hasScale: true },
  rest,
  lines: []
})
const VOLTS = value('12.8', 'V')
const AMPS = value('-4.2', 'A')
const COOLANT = value('82', '°C', 'Coolant')
const OIL = value('4.1', 'bar', 'Oil')
const topOf = ({ y, size }: Figure) => y - size * CAP

/** The edges of what is drawn for a number. */
const edges = (figure: Figure, { room, isSigned, unit, word }: Value) => {
  const unitWidth = unit ? wordWidth(unit) * figure.unit!.size : 0
  const right = figure.unit && !figure.unit.isCentered ? figure.unit.x + unitWidth : figure.x
  const half = word ? (wordWidth(word) * figure.word!.size) / 2 : 0
  return {
    left: Math.min(figure.x - (room + (isSigned ? MINUS : 0)) * figure.size, word ? figure.word!.x - half : Infinity),
    right: Math.max(right, word ? figure.word!.x + half : -Infinity),
    bottom: figure.word?.y ?? figure.unit?.y ?? figure.y
  }
}

describe('compose', () => {
  it('stands the second of two readings on the main number’s line, and starts the first at its top', () => {
    const { lead, rest } = compose(battery(VOLTS, AMPS), '2x1', BOXES['2x1'])
    expect(rest[1]!.y).toBeCloseTo(lead!.y)
    expect(topOf(rest[0]!)).toBeCloseTo(topOf(lead!))
    expect(rest[0]!.x).toBeCloseTo(rest[1]!.x)
    expect(rest[0]!.unit!.x).toBeCloseTo(rest[1]!.unit!.x)
  })

  it('has the same space over what is in a tile and between it', () => {
    const { lead, bar } = compose(battery(VOLTS, AMPS), '2x1', BOXES['2x1'])
    // From the line the name stands on, to the end of the body less what it has past the last line.
    const gaps = [topOf(lead!) + 10.5, bar!.y - lead!.y]
    expect(gaps[0]).toBeCloseTo(gaps[1]!)
    expect(bar!.y + bar!.height).toBeCloseTo(BOXES['2x1'].height - 2)
  })

  it('puts an engine’s readings one over the other beside its dial, each over its word', () => {
    const { dial, rest } = compose(engine(COOLANT, OIL), '2x1', BOXES['2x1'])
    const [coolant, oil] = rest as [Figure, Figure]
    expect(coolant.word!.x).toBeCloseTo(oil.word!.x)
    expect(topOf(oil)).toBeGreaterThan(coolant.word!.y)
    expect(oil.word!.y - oil.y).toBeLessThan(topOf(oil) - coolant.word!.y + oil.word!.size)
    for (const { x, size } of rest) expect(x - 2 * size).toBeGreaterThan(dial!.x + dial!.size * 0.5)
  })

  it('arranges a large tile by its shape', () => {
    const wide = { width: 450, height: 159 }
    const readings = [COOLANT, OIL, value('88', '°C', 'Temp'), value('14.1', 'V', 'Alt')]
    for (const count of [2, 4]) {
      const { dial, rest } = compose(engine(...readings.slice(0, count)), '2x2', wide)
      for (const [index, each] of rest.entries()) {
        expect(each.word!.x).toBeCloseTo(rest[0]!.word!.x)
        expect(each.word!.x).toBeGreaterThan(dial!.x + dial!.size)
        if (index) expect(topOf(each)).toBeGreaterThan(rest[index - 1]!.word!.y)
      }
    }
    // Four numbers with no words are in one row.
    const row = compose(battery(VOLTS, AMPS, VOLTS, AMPS), '2x2', wide).rest
    for (const { y } of row) expect(y).toBeCloseTo(row[0]!.y)
  })

  it('has no bar or dial in the smallest tile beside another number', () => {
    for (const content of [battery(VOLTS), engine(COOLANT)]) {
      const { bar, dial } = compose(content, '1x1', BOXES['1x1'])
      expect([bar, dial]).toEqual([undefined, undefined])
    }
    expect(compose(battery(), '1x1', BOXES['1x1']).bar).toBeDefined()
    expect(compose(engine(), '1x1', BOXES['1x1']).dial).toBeDefined()
  })

  it('stands a level up in a tall tile, over its number, with other numbers or without', () => {
    for (const rest of [[], [VOLTS, AMPS]]) {
      const { bar, lead } = compose(battery(...rest), '1x2', BOXES['1x2'])
      expect(bar!.isUpright).toBe(true)
      expect(bar!.y + bar!.height).toBeLessThan(topOf(lead!))
    }
  })

  it('keeps a level’s bar where it is when its value goes missing', () => {
    const missing = { ...battery(VOLTS, AMPS), lead: { ...battery().lead!, ...value('—') } }
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const) {
      const shown = (content: Content) => ({ ...content, rest: size === '1x1' ? [] : content.rest })
      expect(compose(shown(missing), size, BOXES[size]).bar, size).toEqual(
        compose(shown(battery(VOLTS, AMPS)), size, BOXES[size]).bar
      )
    }
  })

  it('has no bar without a range', () => {
    const { lead } = battery()
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const)
      expect(
        compose({ lead: { ...lead!, hasScale: false }, rest: [], lines: [] }, size, BOXES[size]).bar
      ).toBeUndefined()
  })

  it('ends numbers that matter alike on one line under each other, and stands them on one beside each other', () => {
    const alike: Content = { rest: [value('14.4', 'V'), value('22', 'A')], lines: [] }
    const under = compose(alike, '1x1', BOXES['1x1']).rest
    expect(under[0]!.x).toBeCloseTo(under[1]!.x)
    const beside = compose(alike, '2x1', BOXES['2x1']).rest
    expect(beside[0]!.y).toBeCloseTo(beside[1]!.y)
    for (const drawn of [under, beside]) expect(drawn[0]!.size).toBe(drawn[1]!.size)
  })

  it('keeps them so beside a long main number on a phone', () => {
    const phone = { width: 60, height: 75 }
    const long = { ...battery(VOLTS), lead: { ...battery().lead!, ...value('100.0%') } }
    const { lead, rest } = compose(long, '1x1', phone)
    expect(rest[0]!.size).toBeLessThanOrEqual((lead!.size * 2) / 3 + 0.1)
    expect(rest[0]!.size).toBeGreaterThanOrEqual(12)
  })

  it('makes a long word smaller, and not the number over it', () => {
    const phone = { width: 60, height: 75 }
    const { lead } = compose(
      { lead: { ...value('124.0', undefined, 'gal of 20000 L'), show: 'number' }, rest: [], lines: [] },
      '1x1',
      phone
    )
    expect(lead!.size).toBeGreaterThan(18)
    expect(wordWidth('gal of 20000 L') * lead!.word!.size).toBeLessThanOrEqual(60.01)
  })

  it('has a word within half a digit’s height of its number', () => {
    for (const size of ['2x1', '2x2'] as const)
      for (const { y, size: each, word } of compose(engine(COOLANT, OIL), size, BOXES[size]).rest)
        expect(word!.y - word!.size * CAP - y).toBeLessThanOrEqual(each * CAP * 0.5 + 0.01)
  })

  it('puts them under each other in a square tile, however large', () => {
    const { rest } = compose({ rest: [VOLTS, AMPS], lines: [] }, '2x1', { width: 197, height: 191 })
    expect(rest[0]!.x).toBeCloseTo(rest[1]!.x)
    expect(topOf(rest[1]!)).toBeGreaterThan(rest[0]!.y)
  })

  it('keeps two long readings apart beside a small main number', () => {
    const long = value('-12345.6', 'V')
    const content = { ...battery(long, long), lead: { ...battery().lead!, ...value('-12%') } }
    const { rest } = compose(content, '2x1', { width: 148, height: 75 })
    expect(topOf(rest[1]!) - rest[0]!.y).toBeGreaterThan(rest[0]!.size * 0.2)
  })

  it('draws the others at two thirds of the main number at most', () => {
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const)
      for (const content of [battery(VOLTS, AMPS), engine(COOLANT, OIL)]) {
        const shown = size === '1x1' ? { ...content, rest: content.rest.slice(0, 1) } : content
        const { lead, rest } = compose(shown, size, BOXES[size])
        for (const each of rest) expect(each.size, size).toBeLessThanOrEqual((lead!.size * 2) / 3 + 0.1)
      }
  })

  it('keeps everything inside the tile, however long the numbers are', () => {
    const lengths = ['0', '-8.2', '112.4', '-12345.6']
    const phone = { width: 60, height: 75 }
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const)
      for (const text of lengths)
        for (const words of [false, true])
          for (const box of [
            BOXES[size],
            ...(size === '1x1' ? [phone] : []),
            { width: 860, height: 420 },
            { width: 450, height: 159 }
          ]) {
            const rest = [0, 1].map((n) => value(text, 'V', words ? ['Coolant', 'Oil'][n] : undefined))
            const shown = size === '1x1' ? rest.slice(0, 1) : rest
            const contents: Content[] = [
              { rest, lines: [] },
              ...(['number', 'level', 'gauge'] as const).map((show) => ({
                lead: { ...value(text, 'W'), show, hasScale: true },
                rest: shown,
                lines: []
              }))
            ]
            for (const content of contents) {
              const drawn: Composition = compose(content, size, box)
              const all = [
                ...(content.lead && content.lead.show !== 'gauge' ? [[drawn.lead!, content.lead] as const] : []),
                ...content.rest.map((each, index) => [drawn.rest[index]!, each] as const)
              ]
              for (const [figure, given] of all) {
                const at = `${size} ${box.width} ${content.lead?.show ?? 'alike'} ${text} ${words}`
                const { left, right, bottom } = edges(figure, given)
                expect(left, at).toBeGreaterThan(-9)
                expect(right, at).toBeLessThan(box.width + 9)
                expect(bottom, at).toBeLessThan(box.height + 4)
                expect(topOf(figure), at).toBeGreaterThan(-10)
              }
            }
          }
  })

  it('is larger all through for someone with larger text', () => {
    const { width, height } = BOXES['2x1']
    const usual = compose(battery(VOLTS, AMPS), '2x1', { width, height })
    const large = compose(battery(VOLTS, AMPS), '2x1', { width: width * 2, height: height * 2 }, 2)
    expect(large.lead!.size).toBeCloseTo(usual.lead!.size * 2)
    expect(large.rest[1]!.unit!.x).toBeCloseTo(usual.rest[1]!.unit!.x * 2)
  })
})
