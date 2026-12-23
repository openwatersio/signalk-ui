import { MAX_DECIMALS, type WidgetType } from './types'

const decimals = { type: 'integer', title: 'Decimal places', minimum: 0, maximum: MAX_DECIMALS } as const

/** The widget types built into this UI, in the order they are offered. */
export const TYPES: WidgetType[] = [
  {
    widgets: 1,
    id: 'number',
    name: 'Number',
    description: 'One value, as large as the tile allows.',
    category: 'Basics',
    sizes: ['1x1', '2x1'],
    defaultSize: '1x1',
    slots: { value: { title: 'Value', kind: 'number', required: true } },
    options: { type: 'object', properties: { decimals } },
    preview: { value: { name: 'Depth', value: 12.4, meta: { units: 'm' } } }
  },
  {
    widgets: 1,
    id: 'bar',
    name: 'Level',
    description: 'How full a tank or battery is, as a bar.',
    category: 'Basics',
    sizes: ['2x1', '1x2', '1x1'],
    defaultSize: '2x1',
    slots: {
      value: {
        title: 'Value',
        kind: 'number',
        required: true,
        scaled: true,
        suggest: ['tanks.*.*.currentLevel', 'electrical.batteries.*.capacity.stateOfCharge']
      }
    },
    options: { type: 'object', properties: { decimals } },
    preview: {
      value: {
        name: 'Fuel',
        value: 0.62,
        meta: { units: 'ratio', displayUnits: { formula: 'value * 100', symbol: '%', displayFormat: '0' } }
      }
    }
  },
  {
    widgets: 1,
    id: 'gauge',
    name: 'Gauge',
    description: 'A value on a dial, with its alarm zones.',
    category: 'Basics',
    sizes: ['2x2', '1x1'],
    defaultSize: '2x2',
    slots: { value: { title: 'Value', kind: 'number', required: true, scaled: true } },
    options: { type: 'object', properties: { decimals } },
    preview: {
      value: {
        name: 'Engine',
        value: 358.15,
        meta: {
          units: 'K',
          displayUnits: { formula: 'value - 273.15', symbol: '°C', displayFormat: '0' },
          displayScale: { lower: 313.15, upper: 393.15 },
          zones: [
            { lower: 373.15, upper: 383.15, state: 'warn' },
            { lower: 383.15, state: 'alarm' }
          ]
        }
      }
    }
  }
]

export const typeOf = (id: string) => TYPES.find((type) => type.id === id)
