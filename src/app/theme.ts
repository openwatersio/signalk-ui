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

let windowColor: string | undefined

/**
 * The device's status bar, and the window's title bar once the UI is installed, take the page's color, or the color
 * set for the window while something else fills the page. Chrome reads it from `theme-color`. Safari takes the
 * document's own background, which is also what shows past the ends of the page.
 */
function colorWindow() {
  const root = document.documentElement
  if (windowColor) root.style.setProperty('--window', windowColor)
  else root.style.removeProperty('--window')
  const color = windowColor ?? getComputedStyle(root).getPropertyValue('--page').trim()
  if (!color) return
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.append(meta)
  }
  if (meta.content !== color) meta.content = color
}

/** Colors the window to match what fills the page, such as Home's photo. Nothing goes back to the page's color. */
export function setWindowColor(color?: string) {
  windowColor = color
  colorWindow()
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
