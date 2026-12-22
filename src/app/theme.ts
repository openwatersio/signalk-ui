import { useSyncExternalStore } from 'react'
import { connection } from '@/server/connection'
import { lookFor, type Look } from './look'

export const LOOKS = { light: 'Light', dark: 'Dark', night: 'Night' } as const satisfies Record<Look, string>
/** Automatic follows the boat, and the device when the boat doesn't say. Anything else stays as chosen. */
export type Theme = 'auto' | Look

const KEY = 'signalk-ui.theme'
/** The colors Automatic last chose, to open in until the boat answers. A page that opened light would spoil night vision. */
const LAST_KEY = 'signalk-ui.look'
const prefersDark = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
let current = read()
let look = currentLook()

function savedLook(key: string) {
  const saved = localStorage.getItem(key)
  return saved && saved in LOOKS ? (saved as Look) : undefined
}

function read(): Theme {
  return savedLook(KEY) ?? 'auto'
}

function currentLook(): Look {
  if (current !== 'auto') return current
  if (connection.conditions) return lookFor(connection.conditions, prefersDark.matches)
  return savedLook(LAST_KEY) ?? lookFor({}, prefersDark.matches)
}

/** Colors are in styles/theme.css. This only says which set to use. */
export function applyTheme() {
  look = currentLook()
  if (current === 'auto' && connection.conditions) localStorage.setItem(LAST_KEY, look)
  document.documentElement.dataset.theme = look
  document.documentElement.classList.toggle('dark', look !== 'light')
  colorWindow()
  for (const listener of listeners) listener()
}

/** The device's status bar, and the window's title bar once the UI is installed, take the page's color. */
function colorWindow() {
  const read = (element: Element) => getComputedStyle(element).getPropertyValue('--background').trim()
  let color = read(document.documentElement)
  if (color === 'transparent') {
    // Over Home's photo the page has no color of its own and everything is dark glass, so the bar is dark too.
    const dark = document.createElement('div')
    dark.dataset.theme = look === 'night' ? 'night' : 'dark'
    document.documentElement.append(dark)
    color = read(dark)
    dark.remove()
  }
  if (!color) return
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.append(meta)
  }
  meta.content = color
}

export function setTheme(theme: Theme) {
  current = theme
  localStorage.setItem(KEY, theme)
  applyTheme()
}

prefersDark.addEventListener('change', applyTheme)
// The connection also reports every log line.
connection.subscribe(() => currentLook() !== look && applyTheme())
addEventListener('storage', (event) => event.key === KEY && setTheme(read()))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useTheme = () => useSyncExternalStore(subscribe, () => current)
/** The colors in use now, whoever chose them. */
export const useLook = () => useSyncExternalStore(subscribe, () => look)
