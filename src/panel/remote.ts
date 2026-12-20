import * as React from 'react'
import * as ReactDOM from 'react-dom'

/* Loads a settings screen published as a federated module, the way the standard admin UI does. */

type SharedLibrary = Record<
  string,
  {
    get: () => Promise<() => unknown>
    loaded: true
    from: string
    eager: true
    shareConfig: { singleton: true; requiredVersion: string }
  }
>
interface Container {
  init: (shared: Record<string, SharedLibrary>) => unknown
  get: (module: string) => Promise<() => { default: unknown }>
}

const PANEL = './PluginConfigurationPanel'

export async function loadPanel(packageName: string): Promise<unknown> {
  const url = `/${packageName}/remoteEntry.js`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} is missing.`)
  const container = await loadContainer(packageName, url, await response.text())
  await container.init({ react: share(React), 'react-dom': share(ReactDOM) })
  return (await container.get(PANEL))().default
}

async function loadContainer(packageName: string, url: string, source: string): Promise<Container> {
  if (/\bexport\s*\{|\bimport\.meta\b|^\s*import\b/m.test(source))
    return (await import(/* @vite-ignore */ url)) as Container
  await new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: url, onload: resolve, onerror: reject })
    document.head.append(script)
  })
  const container = (window as unknown as Record<string, Container | undefined>)[packageName.replace(/[-@/]/g, '_')]
  if (!container) throw new Error(`${url} didn't provide a settings screen.`)
  return container
}

const share = (library: unknown): SharedLibrary => ({
  [React.version]: {
    get: () => Promise.resolve(() => library),
    loaded: true,
    from: 'signalk-ui',
    eager: true,
    shareConfig: { singleton: true, requiredVersion: `^${React.version}` }
  }
})
