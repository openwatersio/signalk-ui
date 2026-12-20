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
interface Runtime {
  react: unknown
  reactDom: unknown
  version: string
}
export interface LegacyReact {
  React: { createElement: (type: unknown, props: object) => unknown }
  ReactDOM: { render: (element: unknown, container: Element) => void }
}

const PANEL = './PluginConfigurationPanel'

export async function loadPanel(packageName: string): Promise<{ component: unknown; legacy?: LegacyReact }> {
  const url = `/${packageName}/remoteEntry.js`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} is missing.`)
  const source = await response.text()
  const container = await loadContainer(packageName, url, source)

  // A panel built for another React can't share ours, so it gets the version it was built for.
  const major = /\("react",\s*"(\d+)\./.exec(source)?.[1]
  const legacy = major === '16' ? await loadReact16() : undefined
  await container.init(
    share(
      legacy
        ? { react: legacy.React, reactDom: legacy.ReactDOM, version: '16.14.0' }
        : { react: React, reactDom: ReactDOM, version: React.version }
    )
  )
  const module = (await container.get(PANEL))()
  return { component: module.default, legacy }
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

function share({ react, reactDom, version }: Runtime): Record<string, SharedLibrary> {
  const library = (module: unknown): SharedLibrary => ({
    [version]: {
      get: () => Promise.resolve(() => module),
      loaded: true,
      from: 'signalk-ui',
      eager: true,
      shareConfig: { singleton: true, requiredVersion: `^${version}` }
    }
  })
  return { react: library(react), 'react-dom': library(reactDom) }
}

async function loadReact16(): Promise<LegacyReact> {
  const [react, reactDom] = await Promise.all([
    import('react-16/umd/react.production.min.js?raw'),
    import('react-dom-16/umd/react-dom.production.min.js?raw')
  ])
  const run = (code: string, require: () => unknown) => {
    const module = { exports: {} }
    // oxlint-disable-next-line no-new-func
    new Function('exports', 'module', 'require', 'define', code)(module.exports, module, require, undefined)
    return module.exports
  }
  const React16 = run(react.default, () => undefined) as LegacyReact['React']
  return { React: React16, ReactDOM: run(reactDom.default, () => React16) as LegacyReact['ReactDOM'] }
}
