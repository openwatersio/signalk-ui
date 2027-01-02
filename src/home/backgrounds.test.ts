// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { conditionsFor, dimFor, fit, isDark, photoFor, pick, type Photo, type Scene } from './backgrounds'

const scene = (parts: Partial<Scene> = {}): Scene => ({
  sky: 'clear',
  light: 'day',
  sea: 'calm',
  activity: 'none',
  setting: 'coast',
  moon: 'none',
  ...parts
})
const photo = (id: number, parts: Partial<Photo> = {}): Photo => ({
  ...scene(),
  id,
  brightness: 0.5,
  color: '#000',
  by: '',
  url: '',
  ...parts
})

const NOW = Date.parse('2026-06-21T12:00:00Z')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString()

describe('conditionsFor', () => {
  it('knows nothing on a boat that says nothing', () => {
    expect(conditionsFor({}, NOW)).toEqual({})
  })
  it('reads the light from the sun, and from day or night without it', () => {
    expect(conditionsFor({ sun: 'sunset', mode: 'day' }).light).toBe('golden')
    expect(conditionsFor({ sun: 'dawn' }).light).toBe('dawn')
    expect(conditionsFor({ mode: 'night' }).light).toBe('night')
  })
  it('reads the sky from the forecast for now', () => {
    const sky = (weather: string) => conditionsFor({ forecast: [{ date: at(0), description: weather }] }, NOW).sky
    expect(sky('Clouds overcast clouds')).toBe('overcast')
    expect(sky('Clouds scattered clouds')).toBe('cloud')
    expect(sky('Clear clear sky')).toBe('clear')
    expect(sky('Mist')).toBe('fog')
    expect(sky('Rain light rain')).toBe('rain')
    expect(conditionsFor({ forecast: [{ date: at(0), outside: { cloudCover: 0.1 } }] }, NOW).sky).toBe('clear')
  })
  it('takes foul weather in the coming hours over a fair sky now', () => {
    const fair = { date: at(0), description: 'Clear' }
    const rain = { date: at(6), outside: { precipitationType: 'rain' } }
    expect(conditionsFor({ forecast: [fair, rain] }, NOW).sky).toBe('rain')
    expect(conditionsFor({ forecast: [fair, { date: at(6), wind: { gust: 18 } }] }, NOW).sky).toBe('storm')
    expect(conditionsFor({ forecast: [fair, { date: at(6), description: 'Thunderstorm' }, rain] }, NOW).sky).toBe(
      'storm'
    )
  })
  it('leaves out foul weather that has passed or is more than half a day off', () => {
    const storm = { description: 'Thunderstorm' }
    const forecast = [
      { date: at(0), description: 'Clear' },
      { date: at(-2), ...storm },
      { date: at(30), ...storm }
    ]
    expect(conditionsFor({ forecast }, NOW).sky).toBe('clear')
  })
  it('takes the step that applies now for the sky', () => {
    const forecast = [
      { date: at(-3), description: 'Clouds overcast clouds' },
      { date: at(-1), description: 'Clouds scattered clouds' },
      { date: at(1), description: 'Clear' }
    ]
    expect(conditionsFor({ forecast }, NOW).sky).toBe('cloud')
  })
  it('takes the next step when it starts within a step from now', () => {
    const steps = (first: number) => [
      { date: at(first), description: 'Clear' },
      { date: at(first + 3), description: 'Clouds' }
    ]
    expect(conditionsFor({ forecast: steps(2) }, NOW).sky).toBe('clear')
    expect(conditionsFor({ forecast: steps(4) }, NOW).sky).toBeUndefined()
    // One step alone counts for an hour.
    expect(conditionsFor({ forecast: [{ date: at(0.5), description: 'Clear' }] }, NOW).sky).toBe('clear')
    expect(conditionsFor({ forecast: [{ date: at(2), description: 'Clear' }] }, NOW).sky).toBeUndefined()
  })
  it('knows no sky from a forecast that ended', () => {
    const hourly = [-9, -8, -7].map((hour) => ({ date: at(hour), description: 'Thunderstorm' }))
    expect(conditionsFor({ forecast: hourly }, NOW).sky).toBeUndefined()
    expect(conditionsFor({ forecast: [{ date: at(-2), description: 'Clear' }] }, NOW).sky).toBeUndefined()
    expect(conditionsFor({ forecast: [{ date: at(-2), description: 'Rain' }] }, NOW).sky).toBeUndefined()
  })
  it('keeps the last step for as long as the steps are apart', () => {
    const forecast = [
      { date: at(-5), description: 'Clear' },
      { date: at(-2), description: 'Rain' }
    ]
    expect(conditionsFor({ forecast }, NOW).sky).toBe('rain')
    expect(conditionsFor({ forecast }, NOW + 2 * 3_600_000).sky).toBeUndefined()
  })
  it('takes what the boat publishes for now before the forecast’s step', () => {
    const forecast = [
      { date: at(-0.5), description: 'Clear' },
      { date: at(0.5), description: 'Clear' }
    ]
    expect(conditionsFor({ outlook: { description: 'Clouds overcast clouds' }, forecast }, NOW).sky).toBe('overcast')
    expect(conditionsFor({ outlook: { description: 'Rain' } }, NOW).sky).toBe('rain')
    // One that says nothing leaves it to the forecast.
    expect(conditionsFor({ outlook: { description: ' ' }, forecast }, NOW).sky).toBe('clear')
  })
  it('keeps a storm in force under a fair sky that the boat publishes', () => {
    const forecast = [
      { date: at(-0.5), description: 'Thunderstorm' },
      { date: at(0.5), description: 'Clear' }
    ]
    expect(conditionsFor({ outlook: { description: 'Clear' }, forecast }, NOW).sky).toBe('storm')
  })
  it('knows no sky from an old forecast, whatever the boat publishes of other things', () => {
    const hourly = [-9, -8, -7].map((hour) => ({ date: at(hour), description: 'Thunderstorm' }))
    expect(conditionsFor({ outlook: { wind: { speedTrue: 3 } }, forecast: hourly }, NOW).sky).toBeUndefined()
    expect(conditionsFor({ outlook: { description: 'Clear' }, forecast: hourly }, NOW).sky).toBe('clear')
  })
  it('takes no foul weather beyond half a day from steps that are far apart', () => {
    const forecast = [
      { date: at(0), wind: { speedTrue: 3 } },
      { date: at(24), description: 'Rain' },
      { date: at(48), description: 'Clear' }
    ]
    expect(conditionsFor({ forecast }, NOW).sky).toBeUndefined()
  })
  it('goes by the narrowest gap when the steps change spacing', () => {
    const ahead = [2, 3, 4, 28].map((hour) => ({ date: at(hour), description: 'Clear' }))
    expect(conditionsFor({ forecast: ahead }, NOW).sky).toBeUndefined()
    const past = [-27, -26, -3].map((hour) => ({ date: at(hour), description: 'Rain' }))
    expect(conditionsFor({ forecast: past }, NOW).sky).toBeUndefined()
  })
  it('takes a warning in force or close as a storm', () => {
    expect(conditionsFor({ warnings: [{ startTime: at(-1), endTime: at(2) }] }, NOW).sky).toBe('storm')
    expect(conditionsFor({ warnings: [{ startTime: at(8), endTime: at(20) }] }, NOW).sky).toBe('storm')
    expect(conditionsFor({ warnings: [{ startTime: at(-9), endTime: at(-1) }] }, NOW).sky).toBeUndefined()
  })
  it('reads a low barometer as a storm, and says nothing of a steady one', () => {
    expect(conditionsFor({ pressure: 99_800 }, NOW).sky).toBe('storm')
    expect(conditionsFor({ pressure: 101_800 }, NOW).sky).toBeUndefined()
  })
  it('reads the sea from the waves, and from the wind without them', () => {
    expect(conditionsFor({ waves: 0.05, wind: 12 }).sea).toBe('glassy')
    expect(conditionsFor({ waves: 3 }).sea).toBe('heavy')
    expect(conditionsFor({ wind: 1 }).sea).toBe('glassy')
    expect(conditionsFor({ wind: 4 }).sea).toBe('calm')
    expect(conditionsFor({ wind: 7.4 }).sea).toBe('breezy')
    expect(conditionsFor({ wind: 16 }).sea).toBe('heavy')
  })
  it('reads what the boat is doing, and where from the water', () => {
    expect(conditionsFor({ state: 'moored' }).activity).toBe('docked')
    expect(conditionsFor({ state: 'anchored' }).activity).toBe('anchored')
    expect(conditionsFor({ state: 'not defined' }).activity).toBeUndefined()
    expect(conditionsFor({ water: 297.9 }).setting).toBe('tropical')
    expect(conditionsFor({ water: 281 }).setting).toBe('highlatitude')
    expect(conditionsFor({ water: 290 }).setting).toBeUndefined()
  })
  it('looks to the moon only at night', () => {
    expect(conditionsFor({ sun: 'night', moon: 0.94 }).moon).toBe('full')
    expect(conditionsFor({ sun: 'night', moon: 0.05 }).moon).toBe('stars')
    expect(conditionsFor({ sun: 'day', moon: 0.94 }).moon).toBeUndefined()
  })
})

describe('a forecast that can’t be read', () => {
  it('is left out', () => {
    const unread = [{ description: 'Rain' }, { date: '22/12/2026 10:00', description: 'Thunderstorm' }]
    expect(conditionsFor({ forecast: unread as never }, NOW).sky).toBeUndefined()
    expect(conditionsFor({ forecast: [...unread, { date: at(0), description: 'Clear' }] as never }, NOW).sky).toBe(
      'clear'
    )
  })
  it('takes a warning without an end for the moment it starts', () => {
    expect(conditionsFor({ warnings: [{ startTime: at(3) }] }, NOW).sky).toBe('storm')
    expect(conditionsFor({ warnings: [{ startTime: at(-3) }] }, NOW).sky).toBeUndefined()
  })
})

describe('fit', () => {
  it('counts only what the boat knows', () => {
    expect(fit(scene(), {})).toBe(0)
    expect(fit(scene({ sky: 'storm' }), { sky: 'storm' })).toBe(4)
    expect(fit(scene({ sky: 'storm' }), { sky: 'clear' })).toBe(0)
  })
  it('gives half for a near miss', () => {
    expect(fit(scene({ sky: 'cloud' }), { sky: 'clear' })).toBe(2)
    expect(fit(scene({ sea: 'heavy' }), { sea: 'breezy' })).toBe(1)
  })
  it('puts the sky and the light ahead of the rest', () => {
    const conditions = { sky: 'fog', light: 'dawn', sea: 'glassy', activity: 'anchored' } as const
    const rightSky = fit(scene({ sky: 'fog', light: 'dawn', sea: 'heavy' }), conditions)
    const rightSea = fit(scene({ sea: 'glassy', activity: 'anchored' }), conditions)
    expect(rightSky).toBeGreaterThan(rightSea)
  })
})

describe('pick', () => {
  const photos = [photo(1), photo(2, { sky: 'storm', sea: 'heavy' }), photo(3), photo(4)]
  it('keeps to what fits, and changes with the day', () => {
    expect(pick(photos, { sky: 'storm' }, 0)?.id).toBe(2)
    const days = [0, 1, 2].map((day) => pick(photos, { sky: 'clear' }, day * DAY)?.id)
    expect([...days].sort()).toEqual([1, 3, 4])
    expect(pick(photos, { sky: 'clear' }, DAY + 1000)?.id).toBe(days[1])
  })
  it('moves on with each skip, and comes back around', () => {
    const first = pick(photos, { sky: 'clear' }, 0)?.id
    expect(pick(photos, { sky: 'clear' }, 0, 1)?.id).not.toBe(first)
    expect(pick(photos, { sky: 'clear' }, 0, 3)?.id).toBe(first)
  })
  it('shows any photo when the boat knows nothing, and none when there are none', () => {
    expect(pick(photos, {}, 0)).toBeDefined()
    expect(pick([], { sky: 'storm' })).toBeUndefined()
  })
  it('shows only dark photos at night, when there are any', () => {
    const dark = photo(5, { light: 'dusk', brightness: 0.1 })
    const bright = photo(6, { light: 'night', brightness: 0.4 })
    expect(pick([bright, dark], { light: 'night' }, 0)?.id).toBe(5)
    expect(pick([bright], { light: 'night' }, 0)?.id).toBe(6)
  })
})

describe('photoFor', () => {
  const photos = [photo(1, { sky: 'clear' }), photo(2, { sky: 'storm' })]
  it('suits the conditions until someone chooses', () => {
    expect(photoFor(photos, { kind: 'auto' }, { sky: 'storm' }, NOW)).toEqual({ photo: photos[1], isChosen: false })
  })
  it('shows the photo someone picked, whatever it is like outside', () => {
    expect(photoFor(photos, { kind: 'photo', id: 1 }, { sky: 'storm' }, NOW)).toEqual({
      photo: photos[0],
      isChosen: true
    })
  })
  it('shows nothing when that is the choice', () => {
    expect(photoFor(photos, { kind: 'none' }, { sky: 'storm' }, NOW)).toBeUndefined()
  })
  it('chooses among the photos the boat has kept when it can’t fetch more', () => {
    const kept = [photo(1, { sky: 'clear', kept: true }), photo(2, { sky: 'storm' })]
    expect(photoFor(kept, { kind: 'auto' }, { sky: 'storm' }, NOW, 0, false)?.photo.id).toBe(1)
    expect(photoFor(photos, { kind: 'auto' }, { sky: 'storm' }, NOW, 0, false)).toBeUndefined()
    // A picked photo is still tried, since it may be one the browser has.
    expect(photoFor(kept, { kind: 'photo', id: 2 }, {}, NOW, 0, false)?.photo.id).toBe(2)
  })
  it('suits the conditions when the picked photo is gone', () => {
    expect(photoFor(photos, { kind: 'photo', id: 99 }, { sky: 'storm' }, NOW)).toEqual({
      photo: photos[1],
      isChosen: false
    })
  })
})

describe('after dark', () => {
  it('goes by the light the boat reports', () => {
    expect(isDark('night', 'light')).toBe(true)
    expect(isDark('dusk', 'light')).toBe(true)
    expect(isDark('day', 'dark')).toBe(false)
    expect(isDark('golden', 'dark')).toBe(false)
  })
  it('goes by the look when the boat says nothing', () => {
    expect(isDark(undefined, 'dark')).toBe(true)
    expect(isDark(undefined, 'light')).toBe(false)
  })
  it('dims a photo down to the limit, and leaves a dark one alone', () => {
    expect(0.5 * (1 - dimFor({ brightness: 0.5 }))).toBeCloseTo(0.2)
    expect(dimFor({ brightness: 0.1 })).toBe(0)
  })
})
