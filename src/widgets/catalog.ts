import type { Part } from './tree'
import { MAX_DECIMALS, type Sample, type WidgetType } from './types'

const decimals = { type: 'integer', title: 'Decimal places', minimum: 0, maximum: MAX_DECIMALS } as const
const options = { type: 'object', properties: { decimals } } as const

const column = (...children: Part[]): Part => ({ is: 'stack', children })
const row = (...children: Part[]): Part => ({ is: 'stack', direction: 'row', children })
/** One of a device's lesser readings, with a word for what it is where its unit doesn't say. */
const reading = (slot: string, text?: string): Part =>
  text
    ? row({ is: 'label', text }, { is: 'value', value: slot, unit: 'inline', align: 'end' })
    : { is: 'value', value: slot, unit: 'inline', align: 'end' }

const percent = { units: 'ratio', displayUnits: { formula: 'value * 100', symbol: '%', displayFormat: '0' } }
const celsius = { units: 'K', displayUnits: { formula: 'value - 273.15', symbol: '°C', displayFormat: '0' } }
const sample = (name: string, value: number, units: string, more: Sample['meta'] = {}): Sample => ({
  name,
  value,
  meta: { units, ...more }
})

/** What a charger and an alternator both report, drawn the same way. */
const charging = {
  widgets: 1,
  category: 'Devices',
  sizes: ['2x1', '1x1'],
  defaultSize: '2x1',
  slots: {
    voltage: { title: 'Voltage', kind: 'number', under: 'voltage' },
    current: { title: 'Current', kind: 'number', under: 'current' },
    temperature: { title: 'Temperature', kind: 'number', under: 'temperature' }
  },
  body: [
    {
      sizes: ['1x1'],
      ...column({ is: 'value', value: 'voltage', unit: 'inline' }, { is: 'value', value: 'current', unit: 'inline' })
    },
    row({ is: 'value', value: 'voltage' }, { is: 'value', value: 'current' })
  ]
} satisfies Partial<WidgetType>

/** The widget types built into this UI, in the order they are offered. Each is written in the format an add-on's would be. */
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
    body: { is: 'value', value: 'value' },
    options,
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
    body: [
      {
        sizes: ['1x2'],
        ...column(
          { is: 'bar', value: 'value', direction: 'up', grow: 4 },
          { is: 'value', value: 'value', unit: 'inline' }
        )
      },
      column({ is: 'value', value: 'value', unit: 'inline', align: 'start' }, { is: 'bar', value: 'value' })
    ],
    options,
    preview: { value: { name: 'Fuel', value: 0.62, meta: percent } }
  },
  {
    widgets: 1,
    id: 'gauge',
    name: 'Gauge',
    description: 'A value on a dial, with its alarm zones.',
    category: 'Basics',
    sizes: ['2x2', '1x1'],
    defaultSize: '2x2',
    slots: { value: { title: 'Value', kind: 'number', required: true, scaled: true, dial: true } },
    body: { is: 'gauge', value: 'value' },
    options,
    preview: {
      value: {
        name: 'Engine',
        value: 358.15,
        meta: {
          ...celsius,
          displayScale: { lower: 313.15, upper: 393.15 },
          zones: [
            { lower: 373.15, upper: 383.15, state: 'warn' },
            { lower: 383.15, state: 'alarm' }
          ]
        }
      }
    }
  },
  {
    widgets: 1,
    id: 'battery',
    name: 'Battery',
    description: 'One battery: its charge, voltage and current.',
    category: 'Devices',
    sizes: ['2x1', '1x1', '2x2'],
    defaultSize: '2x1',
    device: { title: 'Battery', each: 'electrical.batteries.*', noun: 'battery', sample: 'House battery' },
    slots: {
      charge: { title: 'Charge', kind: 'ratio', scaled: true, under: 'capacity.stateOfCharge' },
      voltage: { title: 'Voltage', kind: 'number', under: 'voltage' },
      current: { title: 'Current', kind: 'number', under: 'current' },
      power: { title: 'Power', kind: 'number', under: 'power' },
      temperature: { title: 'Temperature', kind: 'number', under: 'temperature' }
    },
    body: [
      {
        sizes: ['1x1'],
        ...column(
          { is: 'value', value: 'charge', unit: 'none', grow: 3 },
          { is: 'value', value: 'voltage', unit: 'inline', grow: 2 }
        )
      },
      {
        sizes: ['2x1'],
        ...row(
          {
            ...column({ is: 'value', value: 'charge', unit: 'none', align: 'start' }, { is: 'bar', value: 'charge' }),
            grow: 3
          },
          { ...column(reading('voltage'), reading('current')), grow: 2 }
        )
      },
      column(
        { is: 'value', value: 'charge', unit: 'none', grow: 3 },
        { is: 'bar', value: 'charge' },
        { ...row(reading('voltage'), reading('current')), grow: 1 },
        { ...row(reading('power'), reading('temperature')), grow: 1 }
      )
    ],
    preview: {
      charge: sample('Charge', 0.82, 'ratio', percent),
      voltage: sample('Voltage', 12.8, 'V'),
      current: sample('Current', -4.2, 'A'),
      power: sample('Power', -54, 'W'),
      temperature: sample('Temperature', 294.15, 'K', celsius)
    }
  },
  {
    widgets: 1,
    id: 'tank',
    name: 'Tank',
    description: 'How full one tank is, and how much it holds.',
    category: 'Devices',
    sizes: ['1x2', '1x1', '2x1'],
    defaultSize: '1x2',
    device: { title: 'Tank', each: 'tanks.*.*', noun: 'tank', sample: 'Fuel tank' },
    slots: {
      level: { title: 'Level', kind: 'ratio', scaled: true, under: 'currentLevel' },
      volume: { title: 'Volume', kind: 'number', under: 'currentVolume' },
      capacity: { title: 'Capacity', kind: 'number', under: 'capacity' }
    },
    body: [
      {
        sizes: ['1x2'],
        ...column(
          { is: 'bar', value: 'level', direction: 'up', grow: 4 },
          { is: 'value', value: 'level', unit: 'inline' },
          { is: 'label', text: { join: [{ slot: 'volume' }, ' of ', { slot: 'capacity' }] }, align: 'center' }
        )
      },
      {
        sizes: ['1x1'],
        ...column({ is: 'value', value: 'level', unit: 'inline', align: 'start' }, { is: 'bar', value: 'level' })
      },
      column(
        { is: 'value', value: 'level', unit: 'inline', align: 'start' },
        { is: 'bar', value: 'level' },
        { is: 'label', text: { join: [{ slot: 'volume' }, ' of ', { slot: 'capacity' }] } }
      )
    ],
    preview: {
      level: sample('Level', 0.62, 'ratio', percent),
      volume: sample('Volume', 0.124, 'm3', {
        displayUnits: { formula: 'value * 1000', symbol: 'L', displayFormat: '0' }
      }),
      capacity: sample('Capacity', 0.2, 'm3', {
        displayUnits: { formula: 'value * 1000', symbol: 'L', displayFormat: '0' }
      })
    }
  },
  {
    widgets: 1,
    id: 'engine',
    name: 'Engine',
    description: 'One engine: its revolutions, temperature and oil pressure.',
    category: 'Devices',
    sizes: ['2x2', '2x1'],
    defaultSize: '2x2',
    device: { title: 'Engine', each: 'propulsion.*', noun: 'engine', sample: 'Port engine' },
    slots: {
      revolutions: { title: 'Revolutions', kind: 'number', scaled: true, under: 'revolutions' },
      coolant: { title: 'Coolant temperature', kind: 'number', under: 'coolantTemperature' },
      temperature: { title: 'Temperature', kind: 'number', under: 'temperature' },
      oil: { title: 'Oil pressure', kind: 'number', under: 'oilPressure' },
      alternator: { title: 'Alternator voltage', kind: 'number', under: 'alternatorVoltage' }
    },
    body: [
      {
        sizes: ['2x1'],
        ...row(
          { is: 'gauge', value: 'revolutions' },
          column(reading('coolant', 'Coolant'), reading('temperature', 'Temp'), reading('oil', 'Oil'))
        )
      },
      column(
        { is: 'gauge', value: 'revolutions', grow: 5 },
        { ...row(reading('coolant', 'Coolant'), reading('temperature', 'Temp')), grow: 1 },
        { ...row(reading('oil', 'Oil'), reading('alternator', 'Alt')), grow: 1 }
      )
    ],
    preview: {
      revolutions: sample('Revolutions', 30, 'Hz', {
        displayUnits: { formula: 'value * 60', symbol: 'rpm', displayFormat: '0' },
        displayScale: { lower: 0, upper: 60 }
      }),
      coolant: sample('Coolant temperature', 355.15, 'K', celsius),
      oil: sample('Oil pressure', 410000, 'Pa', {
        displayUnits: { formula: 'value / 100000', symbol: 'bar', displayFormat: '0.0' }
      }),
      alternator: sample('Alternator voltage', 14.1, 'V')
    }
  },
  {
    widgets: 1,
    id: 'solar-charger',
    name: 'Solar charger',
    description: 'What the panels are making, and what reaches the battery.',
    category: 'Devices',
    sizes: ['2x1', '1x1'],
    defaultSize: '2x1',
    device: { title: 'Solar charger', each: 'electrical.solar.*', noun: 'solar', sample: 'Solar' },
    slots: {
      power: { title: 'Panel power', kind: 'number', under: 'panelPower' },
      panel: { title: 'Panel voltage', kind: 'number', under: 'panelVoltage' },
      voltage: { title: 'Voltage', kind: 'number', under: 'voltage' },
      current: { title: 'Current', kind: 'number', under: 'current' }
    },
    body: [
      {
        sizes: ['1x1'],
        ...column({ is: 'value', value: 'power', grow: 3 }, { is: 'value', value: 'current', unit: 'inline', grow: 2 })
      },
      row(
        { is: 'value', value: 'power', grow: 3 },
        { ...column(reading('panel', 'Panel'), reading('voltage', 'Battery'), reading('current')), grow: 3 }
      )
    ],
    preview: {
      power: sample('Panel power', 186, 'W'),
      panel: sample('Panel voltage', 38.4, 'V'),
      voltage: sample('Voltage', 13.6, 'V'),
      current: sample('Current', 13.2, 'A')
    }
  },
  {
    ...charging,
    id: 'charger',
    name: 'Charger',
    description: 'What a charger is putting into the batteries.',
    device: { title: 'Charger', each: 'electrical.chargers.*', noun: 'charger', sample: 'Shore charger' },
    preview: { voltage: sample('Voltage', 14.4, 'V'), current: sample('Current', 22, 'A') }
  },
  {
    ...charging,
    id: 'alternator',
    name: 'Alternator',
    description: 'What an engine’s alternator is putting out.',
    device: { title: 'Alternator', each: 'electrical.alternators.*', noun: 'alternator', sample: 'Port alternator' },
    preview: { voltage: sample('Voltage', 14.1, 'V'), current: sample('Current', 38, 'A') }
  }
]

export const typeOf = (id: string) => TYPES.find((type) => type.id === id)
