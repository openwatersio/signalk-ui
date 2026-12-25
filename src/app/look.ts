export type Look = 'light' | 'dark' | 'night'

export const LOOKS = { light: 'Light', dark: 'Dark', night: 'Night' } as const satisfies Record<Look, string>

/** Colors are in styles/theme.css. This only says which set the page uses. */
export function showLook(look: Look) {
  document.documentElement.dataset.theme = look
  document.documentElement.classList.toggle('dark', look !== 'light')
}

/** What the boat says about the light outside and whether it is moving. */
export interface Conditions {
  displayMode?: unknown
  mode?: unknown
  state?: unknown
}

/** The Signal K path behind each condition. */
export const CONDITION_PATHS = {
  displayMode: 'environment.displayMode',
  mode: 'environment.mode',
  state: 'navigation.state'
} as const satisfies Record<keyof Conditions, string>

const NOT_UNDERWAY = new Set(['anchored', 'moored', 'aground', 'not-under-way'])
/** Values the specification keeps for later or uses as an example say nothing about the boat. */
const SAYS_NOTHING = /^(reserved|not defined)/i

const isUnderway = (state: unknown) =>
  typeof state === 'string' && !NOT_UNDERWAY.has(state.toLowerCase()) && !SAYS_NOTHING.test(state)

/** A chartplotter's display mode comes as a word, or with its backlight level as `{ mode, backlight }`. */
const modeOf = (displayMode: unknown) =>
  typeof displayMode === 'object' && displayMode ? (displayMode as { mode?: unknown }).mode : displayMode

/**
 * The colors to use when the boat decides. The display's own mode comes first, then day or night outside, then what the
 * device prefers. Night is dark, and the red that keeps night vision while underway.
 */
export function lookFor({ displayMode, mode, state }: Conditions, devicePrefersDark: boolean): Look {
  const light = [modeOf(displayMode), mode].find((value) => value === 'day' || value === 'night')
  if (!light) return devicePrefersDark ? 'dark' : 'light'
  if (light === 'day') return 'light'
  return isUnderway(state) ? 'night' : 'dark'
}

interface Delta {
  updates?: { values?: { path: string; value: unknown }[] }[]
}

/** The conditions after a delta, or the same object when it changed none of them. */
export function readConditions(conditions: Conditions, delta: Delta): Conditions {
  let next = conditions
  for (const update of delta.updates ?? [])
    for (const { path, value } of update.values ?? [])
      for (const [key, conditionPath] of Object.entries(CONDITION_PATHS))
        if (path === conditionPath && next[key as keyof Conditions] !== value) next = { ...next, [key]: value }
  return next
}
