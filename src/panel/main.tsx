import * as React from 'react'
import * as ReactDOM from 'react-dom'
import * as ReactDOMClient from 'react-dom/client'
import * as ReactJSXRuntime from 'react/jsx-runtime'
import { Component, useState, type ComponentType, type ReactNode } from 'react'
import 'bootstrap/dist/css/bootstrap.min.css'
import '@fortawesome/fontawesome-free/css/all.min.css'
import 'simple-line-icons/dist/styles/simple-line-icons.css'
import './panel.css'
import { request } from '@/server/http'
import type { Plugin } from '@/server/types'
import { loadPanel, type LegacyReact } from './remote'

/* The page inside the frame that shows a plugin's own settings screen. See settings/CustomPanel.tsx. */

// Panels rely on finding these, as they do in the standard admin UI.
Object.assign(window, {
  serverRoutesPrefix: '/skServer',
  __SK_REACT__: React,
  __SK_REACT_DOM__: ReactDOM,
  __SK_REACT_DOM_CLIENT__: ReactDOMClient,
  __SK_REACT_JSX_RUNTIME__: ReactJSXRuntime
})

interface PanelProps {
  configuration: unknown
  save: (configuration: Record<string, unknown>) => void
}

const params = new URLSearchParams(location.search)
const packageName = params.get('package')!
const root = document.getElementById('root')!
document.documentElement.dataset.bsTheme = params.get('theme') ?? 'light'
const tell = (message: object) => parent.postMessage(message, location.origin)
new ResizeObserver(() => tell({ type: 'height', height: Math.ceil(root.getBoundingClientRect().height) })).observe(root)

void start()

async function start() {
  const reactRoot = () => ReactDOMClient.createRoot(root)
  try {
    const [plugins, panel] = await Promise.all([request<Plugin[]>('/skServer/plugins'), loadPanel(packageName)])
    const plugin = plugins.find((p) => p.packageName === packageName)
    if (!plugin) throw new Error(`${packageName} isn't running.`)
    let options = plugin.data ?? {}
    const save = async (configuration: Record<string, unknown>) => {
      options = { ...options, configuration }
      await request(`/skServer/plugins/${encodeURIComponent(plugin.id)}/config`, { method: 'POST', body: options })
      tell({ type: 'saved' })
    }
    if (panel.legacy) renderLegacy(panel.legacy, panel.component, options.configuration, save)
    else
      reactRoot().render(
        <Problem>
          <Panel component={panel.component as ComponentType<PanelProps>} initial={options.configuration} save={save} />
        </Problem>
      )
  } catch (error) {
    reactRoot().render(<Failed message={error instanceof Error ? error.message : String(error)} />)
  }
}

type Save = (configuration: Record<string, unknown>) => Promise<void>

function Panel({
  component: Screen,
  initial,
  save
}: {
  component: ComponentType<PanelProps>
  initial: unknown
  save: Save
}) {
  const [configuration, setConfiguration] = useState(initial)
  return (
    <Screen
      configuration={configuration}
      save={(next) => {
        setConfiguration(next)
        void save(next)
      }}
    />
  )
}

function renderLegacy({ React, ReactDOM }: LegacyReact, screen: unknown, initial: unknown, save: Save) {
  const render = (configuration: unknown) =>
    ReactDOM.render(
      React.createElement(screen, {
        configuration,
        save: (next: Record<string, unknown>) => {
          render(next)
          void save(next)
        }
      }),
      root
    )
  render(initial)
}

class Problem extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError = (error: Error) => ({ error })
  override render() {
    return this.state.error ? <Failed message={this.state.error.message} /> : this.props.children
  }
}

const Failed = ({ message }: { message: string }) => (
  <div className="py-4 text-center">
    <p className="fw-semibold mb-1">This extension’s settings screen won’t load</p>
    <p className="small text-secondary">{message}</p>
  </div>
)
