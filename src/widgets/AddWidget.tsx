import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet, SheetClose } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { AppPreview, DashboardPreview } from '@/home/AppSettings'
import { findApps } from '@/home/layout'
import type { App } from '@/home/model'
import { TYPES } from './catalog'
import { sampleOf } from './slots'
import type { WidgetType } from './types'
import { Preview } from './Widget'

interface AddWidgetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  apps: App[]
  /** Sets up a widget of the chosen type. */
  onType: (type: WidgetType) => void
  /** Sets up a widget that shows an app: the one found by its name, or one still to be chosen. */
  onApp: (app?: string) => void
  /** Goes on to the dashboards there are to add. */
  onDashboard: () => void
}

interface Choice {
  key: string
  name: string
  line?: string
  picture: ReactNode
  onChoose: () => void
}

/**
 * The kinds of widget there are, to pick one to set up. An app is one of them, and is also found by its own name.
 * A new dashboard is added here too.
 */
export function AddWidget({ open, onOpenChange, apps, onType, onApp, onDashboard }: AddWidgetProps) {
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (text: string) => words.every((word) => text.toLowerCase().includes(word))
  const app: Choice = {
    key: 'app',
    name: 'App',
    line: 'An app on the boat, as its icon or running on the dashboard.',
    picture: <AppPreview scale={0.8} />,
    onChoose: () => onApp()
  }
  const dashboard: Choice = {
    key: 'dashboard',
    name: 'Dashboard',
    picture: <DashboardPreview scale={0.8} />,
    onChoose: onDashboard
  }
  const found: Choice[] = [
    ...(matches(`${app.name} ${app.line}`) ? [app] : []),
    ...TYPES.filter((type) => matches(`${type.name} ${type.description} ${type.category}`)).map((type) => ({
      key: type.id,
      name: type.name,
      line: type.description,
      // Each at its smallest size, so every row's picture is the same shape whatever sizes the type has.
      picture: <Preview {...sampleOf(type)} size={type.sizes.includes('1x1') ? '1x1' : type.defaultSize} scale={0.8} />,
      onChoose: () => onType(type)
    })),
    ...(words.length ? findApps(apps, query) : []).map((each) => ({
      key: `app:${each.id}`,
      name: each.name,
      line: 'App',
      picture: <AppPreview app={each} scale={0.8} />,
      onChoose: () => onApp(each.id)
    })),
    ...(matches(dashboard.name) ? [dashboard] : [])
  ]
  return (
    <Sheet
      label="Add"
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setQuery('')
      }}
    >
      <div className="flex flex-none items-center gap-2 p-3">
        <div className="min-w-0 flex-1">
          <SearchField label="Search widgets" value={query} onChange={setQuery} />
        </div>
        <SheetClose render={<Button variant="ghost" size="icon" aria-label="Close" />}>
          <X />
        </SheetClose>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]">
        {found.length ? (
          <ul aria-label="Widgets" className="divide-y">
            {found.map(({ key, name, line, picture, onChoose }) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    onChoose()
                  }}
                  className="flex w-full items-center gap-4 px-5 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  {picture}
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium">{name}</span>
                    {line && <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{line}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Message title="No widget matches" />
        )}
      </div>
    </Sheet>
  )
}
