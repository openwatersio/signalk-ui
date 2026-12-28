import { createElement } from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/home.json'
import { flatten, type Item } from '@/data/model'
import type { WidgetItem } from '@/home/model'
import { startPages } from '@/home/templates'
import type { UnitDefinition } from '@/server/types'
import { typeOf } from '@/widgets/catalog'
import { choiceFor, optionsOf, readWidget, severityOf, sizeOf, type Context } from '@/widgets/slots'
import { Widget } from '@/widgets/Widget'

interface WidgetCase {
  name: string
  item: WidgetItem
  tree: object
  definitions?: Record<string, UnitDefinition>
  expected: object
}

/** What a widget says with room for only one number, as the native apps show it. */
function say(item: WidgetItem, context: Context) {
  const type = typeOf(item.widget)
  const reading = readWidget(item, type, context)
  const size = sizeOf(item, type)
  const shown = Object.entries(reading.slots).filter(([slot]) => !reading.absent.has(slot))
  if (!type || !reading.isSet || !shown.length) {
    const [title, note] = render(createElement(Widget, { item, context })).container.firstElementChild!.children
    return { size, title: title!.textContent, note: note!.textContent }
  }
  const worst = shown.reduce((a, b) => (severityOf(b[1].state) > severityOf(a[1].state) ? b : a))
  const [slot, { text, unit, side, state, message, isStale }] = worst
  const word = type.fields?.find(({ id }) => id === slot)?.label ?? (slot === 'capacity' ? 'Capacity' : undefined)
  return {
    size,
    title: reading.name,
    short: reading.short,
    // Which of the two to show, where someone chose.
    called: optionsOf(item).name,
    word,
    text,
    unit,
    // Null dead ahead, where an angle that has no sides has nothing.
    side,
    // Every state that is no trouble reads the same.
    state: severityOf(state) ? state : undefined,
    message: severityOf(state) ? message : undefined,
    isStale: isStale || undefined,
    opens: choiceFor(item, type, slot)?.path
  }
}

describe('widgets', () => {
  it.each(contract.widgets as unknown as WidgetCase[])('$name', ({ item, tree, definitions, expected }) => {
    const items: Item[] = flatten(structuredClone(tree) as Parameters<typeof flatten>[0])
    const byPath = new Map(items.map((each) => [each.path, each]))
    expect(JSON.parse(JSON.stringify(say(item, { byPath, definitions })))).toEqual(expected)
  })
})

describe('starters', () => {
  it.each(contract.starters)('$name', ({ paths, expected }) => {
    // On the web Home has more than these, and in an order of its own.
    const [home] = startPages(paths.map((path) => ({ path, value: 1, values: {} })))
    const numbers = (home!.items as WidgetItem[]).filter(({ widget }) => widget === 'number')
    expect(numbers.map((each) => each.paths!.value!.path).toSorted()).toEqual(expected.toSorted())
  })
})
