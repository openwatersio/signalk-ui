import { describe, expect, it } from 'vitest'
import type { Size } from '@/home/model'
import { compose, type Composition, type Content, type Figure, type Lead, type Value } from './compose'
import { CAP, MINUS, numberWidth, wordWidth } from './metrics'

const value = (text: string, unit?: string, label?: string): Value => ({
  room: numberWidth(text.replace('-', '')),
  isSigned: text.startsWith('-'),
  unit,
  label
})
const level = (...rest: Value[]): Content => ({ lead: { ...value('82%'), show: 'level', hasScale: true }, rest })
const VOLTS = value('12.8', 'V')
const AMPS = value('-4.2', 'A')
const WATTS = value('-54', 'W')
const CELSIUS = value('21', '°C')
const COOLANT = value('82', '°C', 'Coolant')
const OIL = value('4.1', 'bar', 'Oil')
const ALT = value('14.1', 'V', 'Alt')

const WIDGETS: Record<string, Content> = {
  battery: level(VOLTS, AMPS, WATTS, CELSIUS),
  tank: level(value('124', 'L')),
  bar: level(),
  number: { lead: { ...value('12.4', 'm'), show: 'number' }, rest: [] },
  solar: {
    lead: { ...value('186', 'W'), show: 'number' },
    rest: [value('13.2', 'A', 'Current'), value('13.6', 'V', 'Battery'), value('38.4', 'V', 'Panel')]
  },
  engine: { lead: { ...value('1800', 'rpm'), show: 'gauge', hasScale: true }, rest: [COOLANT, OIL, ALT] },
  gauge: { lead: { ...value('85', '°C'), show: 'gauge', hasScale: true }, rest: [] },
  graph: { lead: { ...value('18.7', 'kn'), show: 'graph', keys: 2 }, rest: [] },
  charger: { rest: [value('14.4', 'V'), value('-22', 'A')] }
}
/** The widgets whose other readings have no bearing on where the main number is: not in a dial, and not alone. */
const LED = ['battery', 'tank', 'bar', 'solar']
const COUNT: Record<Size, number> = { '1x1': 1, '1x2': 1, '2x1': 2, '2x2': 4 }

/** Every size of body that Home's grid gives a tile, from a phone to a large screen. */
const RANGES: Record<Size, [[number, number], [number, number]]> = {
  '1x1': [
    [60, 240],
    [47, 219]
  ],
  '2x1': [
    [140, 540],
    [47, 219]
  ],
  '1x2': [
    [60, 240],
    [139, 479]
  ],
  '2x2': [
    [140, 540],
    [139, 479]
  ]
}
const boxes = (size: Size) => {
  const [[left, right], [top, bottom]] = RANGES[size]
  const steps = (from: number, to: number) =>
    Array.from({ length: Math.ceil((to - from) / 12) + 1 }, (_, n) => from + n * 12)
  return steps(left, right).flatMap((width) => steps(top, bottom).map((height) => ({ width, height })))
}

interface Edges {
  is: string
  left: number
  right: number
  top: number
  bottom: number
}
/** The edges of everything that is drawn for a widget. */
function edgesOf({ lead, rest, bar, dial, graph, keys }: Composition, content: Content): Edges[] {
  const text = (
    is: string,
    at: { x: number; y: number; size: number; isCentered?: boolean },
    width: number,
    end = false
  ): Edges => {
    const left = end ? at.x - width * at.size : at.isCentered ? at.x - (width * at.size) / 2 : at.x
    return { is, left, right: left + width * at.size, top: at.y - at.size * CAP, bottom: at.y }
  }
  const figure = (is: string, at: Figure | undefined, { room, isSigned, unit, label }: Value) =>
    at
      ? [
          text(is, at, room + (isSigned ? MINUS : 0), true),
          ...(unit ? [text(`${is} unit`, at.unit!, wordWidth(unit))] : []),
          ...(label && at.label ? [text(`${is} label`, at.label, wordWidth(label))] : [])
        ]
      : []
  const box = (is: string, { x, y, width, height }: { x: number; y: number; width: number; height: number }) => ({
    is,
    left: x,
    right: x + width,
    top: y,
    bottom: y + height
  })
  return [
    ...(content.lead ? figure(dial ? 'dial number' : 'main', lead, content.lead) : []),
    ...rest.flatMap((at, index) => figure(`reading ${index}`, at, content.rest[index]!)),
    ...(bar ? [box('bar', bar)] : []),
    ...(graph ? [box('graph', graph)] : []),
    ...(keys ? [box('keys', keys)] : [])
  ]
}

const SWAPS: Record<string, (value: Value) => Value> = {
  'as usual': (value) => value,
  negative: (value) => ({ ...value, isSigned: true }),
  'a digit longer': (value) => ({ ...value, room: value.room + numberWidth('0') })
}
const swapped = ({ lead, rest }: Content, swap: (value: Value) => Value): Content => ({
  ...(lead && { lead: { ...lead, ...swap(lead) } as Lead }),
  rest: rest.map(swap)
})

describe('compose, in every tile Home has', () => {
  const sizes = Object.keys(RANGES) as Size[]

  it.each(sizes)('keeps what is drawn in a %s inside the tile and apart', (size) => {
    const wrong: string[] = []
    for (const box of boxes(size))
      for (const [name, widget] of Object.entries(WIDGETS))
        for (const [how, swap] of Object.entries(SWAPS)) {
          const content = swapped(widget, swap)
          // One cell has no key.
          if (size === '1x1' && content.lead) content.lead = { ...content.lead, keys: 0 }
          const drawn = edgesOf(compose(content, size, box), content)
          const at = `${name} ${how} in ${box.width}x${box.height}`
          if (!drawn.length) wrong.push(`${at}: nothing`)
          for (const { is, left, right, top, bottom } of drawn)
            if (left < -1 || right > box.width + 1 || top < -4 || bottom > box.height + 3) wrong.push(`${at}: ${is}`)
          drawn.forEach((a, index) => {
            for (const b of drawn.slice(index + 1))
              if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)
                wrong.push(`${at}: ${a.is} over ${b.is}`)
          })
        }
    expect(wrong).toEqual([])
  })

  it.each(sizes)('draws the main numbers of different widgets in a %s in one size', (size) => {
    const odd: string[] = []
    let all = 0
    for (const box of boxes(size)) {
      const drawn = LED.map((name) => compose(WIDGETS[name]!, size, box).lead!.size)
      all++
      if (Math.max(...drawn) > Math.min(...drawn) * 1.1) odd.push(`${box.width}x${box.height}: ${drawn.join(' ')}`)
    }
    // A tile with hardly room for two numbers has them smaller, to keep the second.
    expect(odd.length / all, odd.join('\n')).toBeLessThan(0.05)
  })

  it.each(sizes)(
    'has the other readings in a %s in one size, stacked beside the main one or in rows under it',
    (size) => {
      for (const box of boxes(size))
        for (const name of ['battery', 'solar', 'engine']) {
          const at = `${name} in ${box.width}x${box.height}`
          const { lead, rest } = compose(WIDGETS[name]!, size, box)
          const drawn = rest.filter((each) => !!each)
          expect(drawn.length).toBeLessThanOrEqual(COUNT[size])
          if (!drawn.length) continue
          const [first] = drawn
          for (const each of drawn) expect(each.size, at).toBe(first!.size)
          if (first!.y - first!.size * CAP < lead!.y)
            for (const each of drawn) {
              expect(each.x, at).toBeCloseTo(first!.x)
              expect(each.unit!.x, at).toBeCloseTo(first!.unit!.x)
            }
          else {
            const rows = new Set(drawn.map(({ y }) => y.toFixed(2)))
            expect(rows.size, at).toBe(drawn.length === 4 && box.width < 200 ? 2 : 1)
          }
        }
    }
  )

  it.each(sizes)('draws the readings under a main number in a %s in one size for every widget', (size) => {
    for (const box of boxes(size).filter(({ width, height }) => width <= height * 1.5)) {
      const drawn = ['battery', 'solar'].flatMap(
        (name) => compose(WIDGETS[name]!, size, box).rest.find(Boolean)?.size ?? []
      )
      expect(Math.max(...drawn) - Math.min(...drawn), `${box.width}x${box.height}`).toBeLessThan(3)
    }
  })

  it.each(sizes)('has either every label in a %s or none', (size) => {
    for (const box of boxes(size))
      for (const [name, widget] of Object.entries(WIDGETS)) {
        const { rest } = compose(widget, size, box)
        rest.forEach((each, index) => {
          if (each) expect(!!each.label, `${name} in ${box.width}x${box.height}`).toBe(!!widget.rest[index]!.label)
        })
      }
  })

  it.each(sizes)('runs a bar that lies down in a %s across all of it', (size) => {
    for (const box of boxes(size))
      for (const name of ['battery', 'tank', 'bar']) {
        const { bar } = compose(WIDGETS[name]!, size, box)
        if (bar && !bar.isUpright) expect([bar.x, bar.width]).toEqual([0, box.width])
      }
  })
})

describe('compose, with long values', () => {
  const LONG = value('-1234.567', 'A')

  it('draws the lines of a graph however long its number is', () => {
    for (const size of Object.keys(RANGES) as Size[])
      for (const box of boxes(size))
        for (const text of ['101325', '-1234567.8']) {
          const drawn = compose({ lead: { ...value(text, 'Pa'), show: 'graph' }, rest: [] }, size, box)
          const at = `${text} in ${box.width}x${box.height}`
          expect(drawn.graph?.height, at).toBeGreaterThan(12)
          expect(drawn.graph!.width, at).toBeGreaterThan(40)
        }
  })

  it('says which line is which in a graph however long its number is', () => {
    for (const size of ['1x2', '2x1', '2x2'] as Size[])
      for (const box of boxes(size)) {
        const lead = { ...value('-1234567.8', 'hPa'), show: 'graph' as const, keys: 2 }
        const { graph, keys } = compose({ lead, rest: [] }, size, box)
        const at = `${size} in ${box.width}x${box.height}`
        if (box.height >= 75) expect(keys, at).toBeDefined()
        expect(graph!.height, at).toBeGreaterThan(8)
        expect(graph!.y + graph!.height, at).toBeLessThanOrEqual(box.height + 1)
      }
  })

  it('draws every one of the values that are alike', () => {
    for (const size of Object.keys(RANGES) as Size[])
      for (const box of boxes(size)) {
        const content = { rest: [value('14.4', 'V'), LONG] }
        const drawn = compose(content, size, box)
        expect(drawn.rest.filter(Boolean)).toHaveLength(2)
        expect(Math.min(...drawn.rest.map((each) => each!.size)), `${box.width}x${box.height}`).toBeGreaterThan(7)
        for (const { is, left, right } of edgesOf(drawn, content)) {
          expect(left, `${is} in ${box.width}x${box.height}`).toBeGreaterThan(-1)
          expect(right, `${is} in ${box.width}x${box.height}`).toBeLessThan(box.width + 1)
        }
      }
  })

  it('keeps a row a row as its values grow to four digits', () => {
    for (let width = 200; width < 540; width += 4) {
      const { rest } = compose(level(VOLTS, value('-78.1', 'A'), value('-1000', 'W'), CELSIUS), '2x2', {
        width,
        height: 400
      })
      expect(new Set(rest.map((each) => each?.y)).size, `${width}`).toBe(1)
    }
  })
})

describe('compose', () => {
  const WIDE = { width: 205, height: 75 }
  const LARGE = { width: 205, height: 199 }

  it('has the main number of a wide tile at its left edge, and the readings at its right', () => {
    const { lead, rest } = compose(level(VOLTS, AMPS), '2x1', WIDE)
    expect(lead!.x - value('82%').room * lead!.size).toBeCloseTo(0)
    expect(rest[1]!.unit!.x + wordWidth('V') * rest[1]!.unit!.size).toBeCloseTo(WIDE.width, 0)
  })

  it('stands the last of two readings on the main number’s line, and starts the first at its top', () => {
    const { lead, rest } = compose(level(VOLTS, AMPS), '2x1', WIDE)
    const topOf = ({ y, size }: Figure) => y - size * CAP
    expect(rest[1]!.y).toBeCloseTo(lead!.y)
    expect(topOf(rest[0]!)).toBeCloseTo(topOf(lead!))
  })

  it('stands one reading on the main number’s line', () => {
    const { lead, rest } = compose(level(VOLTS), '2x1', WIDE)
    expect(rest[0]!.y).toBeCloseTo(lead!.y)
  })

  it('has labels before the numbers in a stack, and under them in a row or where the tile is narrow', () => {
    const isBeside = (size: Size, box: { width: number; height: number }) => {
      const [first] = compose(WIDGETS.solar!, size, box).rest
      return first!.label!.y === first!.y && first!.label!.x < first!.x
    }
    expect(isBeside('2x1', WIDE)).toBe(true)
    expect(isBeside('2x1', { width: 148, height: 75 })).toBe(false)
    expect(isBeside('2x2', LARGE)).toBe(false)
  })

  it('moves no other reading of a row when one gains a digit', () => {
    const before = compose(WIDGETS.battery!, '2x2', LARGE).rest
    const after = compose(level(VOLTS, AMPS, value('-540', 'W'), CELSIUS), '2x2', LARGE).rest
    for (const index of [0, 1, 3]) expect(after[index]).toEqual(before[index])
  })

  it('gives a dial’s number the lead over what is beside it', () => {
    for (const [size, box] of [
      ['2x1', WIDE],
      ['2x2', LARGE]
    ] as const) {
      const { lead, rest, dial } = compose(WIDGETS.engine!, size, box)
      expect(dial).toBeDefined()
      expect(lead!.size).toBeGreaterThan(rest[0]!.size * 1.4)
    }
  })

  it('leaves out the last of what is fine before a reading in an alarm zone', () => {
    const tight = { width: 89, height: 75 }
    const rest = [VOLTS, { ...AMPS, severity: 3 }]
    expect(compose(level(...rest), '1x1', tight).rest.map((each) => !!each)).toEqual([false, true])
    expect(compose(level(VOLTS, AMPS), '1x1', tight).rest.map((each) => !!each)).toEqual([true, false])
  })

  it('draws numbers that are alike in one size, side by side where the tile is wide', () => {
    const { rest: wide } = compose(WIDGETS.charger!, '2x1', WIDE)
    expect(wide[0]!.y).toBe(wide[1]!.y)
    const { rest: narrow } = compose(WIDGETS.charger!, '1x1', { width: 89, height: 75 })
    expect(narrow[0]!.x).toBe(narrow[1]!.x)
    for (const [first, second] of [wide, narrow]) expect(first!.size).toBe(second!.size)
  })

  it('has no bar or dial for a value with no range', () => {
    const drawn = (show: Lead['show']) =>
      compose({ lead: { ...value('0.82'), show, hasScale: false }, rest: [VOLTS] }, '2x2', LARGE)
    expect(drawn('level').bar).toBeUndefined()
    expect(drawn('gauge').dial).toBeUndefined()
  })

  it('stands a level up in a tall tile, over its number', () => {
    const { bar, lead, rest } = compose(WIDGETS.tank!, '1x2', { width: 89, height: 199 })
    expect(bar!.isUpright).toBe(true)
    expect(bar!.y + bar!.height).toBeLessThan(lead!.y - lead!.size * CAP)
    expect(rest[0]!.y).toBeGreaterThan(lead!.y)
  })

  it('has a graph beside its number in a wide tile, and under it in any other', () => {
    const wide = compose(WIDGETS.graph!, '2x1', WIDE)
    expect(wide.graph!.x).toBeGreaterThan(wide.lead!.unit!.x)
    const large = compose(WIDGETS.graph!, '2x2', LARGE)
    expect(large.graph!.y).toBeGreaterThan(large.lead!.y)
  })

  it('is the same picture, only larger, for someone with larger text', () => {
    const usual = compose(WIDGETS.battery!, '2x1', WIDE)
    const larger = compose(WIDGETS.battery!, '2x1', { width: WIDE.width * 1.5, height: WIDE.height * 1.5 }, 1.5)
    expect(larger.lead!.size).toBeCloseTo(usual.lead!.size * 1.5)
    expect(larger.bar!.width).toBeCloseTo(usual.bar!.width * 1.5)
  })
})
