import type { Page } from '@playwright/test'

const value = (value: unknown, units?: string, meta: Record<string, unknown> = {}) => ({
  value,
  $source: 'test',
  timestamp: new Date().toISOString(),
  ...(units && { meta: { units, ...meta } })
})
const percent = { displayUnits: { formula: 'value * 100', symbol: '%', displayFormat: '0' } }
const liters = { displayUnits: { formula: 'value * 1000', symbol: 'L', displayFormat: '0' } }
const celsius = { displayUnits: { formula: 'value - 273.15', symbol: '°C', displayFormat: '0' } }

/** Devices the sample boat doesn't have, as the server would report them. */
export const DEVICES = {
  electrical: {
    batteries: {
      house: {
        name: value('House bank'),
        voltage: value(12.8, 'V'),
        current: value(-4.2, 'A'),
        temperature: value(294.15, 'K', celsius),
        capacity: { stateOfCharge: value(0.82, 'ratio', percent) }
      },
      // One that reports only a voltage, as a starter battery on a simple monitor does.
      starter: { voltage: value(12.6, 'V') }
    },
    solar: { 1: { panelPower: value(186, 'W'), panelVoltage: value(38.4, 'V'), current: value(13.2, 'A') } },
    chargers: { shore: { voltage: value(14.4, 'V'), current: value(22, 'A') } }
  },
  tanks: {
    fuel: {
      0: {
        currentLevel: value(0.62, 'ratio', percent),
        capacity: value(0.2, 'm3', liters),
        currentVolume: value(0.124, 'm3', liters)
      }
    },
    freshWater: {
      0: { currentLevel: value(0.9, 'ratio', percent) },
      1: {
        currentLevel: value(0.12, 'ratio', {
          ...percent,
          zones: [{ upper: 0.2, state: 'warn', message: 'Low water' }]
        })
      }
    }
  },
  propulsion: {
    port: {
      revolutions: value(30, 'Hz', {
        displayUnits: { formula: 'value * 60', symbol: 'rpm', displayFormat: '0' },
        displayScale: { lower: 0, upper: 60 }
      }),
      coolantTemperature: value(355.15, 'K', celsius),
      oilPressure: value(410000, 'Pa', {
        displayUnits: { formula: 'value / 100000', symbol: 'bar', displayFormat: '0.0' }
      })
    }
  }
}

const isTree = (node: unknown): node is Record<string, unknown> =>
  !!node && typeof node === 'object' && !Array.isArray(node)
const merge = (into: Record<string, unknown>, from: Record<string, unknown>): Record<string, unknown> => {
  const out = { ...into }
  for (const [key, node] of Object.entries(from))
    out[key] = isTree(node) && isTree(out[key]) && !('value' in node) ? merge(out[key], node) : node
  return out
}

/** Gives the boat more to report than the sample data has, for this page only. Call it before the page loads. */
export const report = async (page: Page, more: Record<string, unknown> = DEVICES) => {
  if ('name' in more)
    await page.route('**/signalk/v1/api/vessels/self/name', (route) => route.fulfill({ json: more.name }))
  await page.route('**/signalk/v1/api/vessels/self?*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: merge((await response.json()) as Record<string, unknown>, more) })
  })
}
