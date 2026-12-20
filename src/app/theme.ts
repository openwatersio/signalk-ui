import { useSyncExternalStore } from 'react'

export const THEMES = { system: 'Same as device', light: 'Light', dark: 'Dark', night: 'Night' } as const
export type Theme = keyof typeof THEMES

const KEY = 'signalk-ui.theme'
const prefersDark = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
let current = read()

function read(): Theme {
  const saved = localStorage.getItem(KEY)
  return saved && saved in THEMES ? (saved as Theme) : 'system'
}

/** Colors are in styles/theme.css. This only says which set to use. */
export function applyTheme() {
  const look = current === 'system' ? (prefersDark.matches ? 'dark' : 'light') : current
  document.documentElement.dataset.theme = look
  document.documentElement.classList.toggle('dark', look !== 'light')
}

export function setTheme(theme: Theme) {
  current = theme
  localStorage.setItem(KEY, theme)
  applyTheme()
  for (const listener of listeners) listener()
}

prefersDark.addEventListener('change', applyTheme)
addEventListener('storage', (event) => event.key === KEY && setTheme(read()))

export const useTheme = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current
  )
