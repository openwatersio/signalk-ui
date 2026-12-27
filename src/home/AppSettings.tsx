import { useState } from 'react'
import { AppWindow, ChevronLeft, LayoutDashboard, type LucideIcon } from 'lucide-react'
import { PluginIcon } from '@/plugins/PluginIcon'
import { nameOf } from '@/plugins/model'
import { Card, Row } from '@/components/Card'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { Chooser, SettingsBar, SizeButton, Sizes } from '@/widgets/WidgetSettings'
import { canShow, findApps, MOST_FRAMES, type AppChoice } from './layout'
import type { App, AppItem, FrameItem, LayoutPage } from './model'

/** An app on Home is its icon, or the app itself running in its place. */
export const APP_SIZES = { icon: 'Icon', pane: 'Pane' }

const PlainIcon = ({ Icon }: { Icon: LucideIcon }) => (
  <span
    style={{ width: 64, height: 64, borderRadius: 14 }}
    className="flex items-center justify-center bg-primary text-primary-foreground"
  >
    <Icon className="size-8" />
  </span>
)

/** A dashboard, drawn as a kind of app is where one of them is chosen. */
export const DashboardPreview = ({ scale = 1 }: { scale?: number }) => (
  <span
    aria-hidden
    className="pointer-events-none flex flex-none items-center justify-center"
    style={{ width: 112, height: 124, zoom: scale }}
  >
    <PlainIcon Icon={LayoutDashboard} />
  </span>
)

/** An app at one of its sizes, as a picture: its icon, or a page with the app as its largest pane. The app isn't run for it. */
export function AppPreview({ app, isPane, scale = 1 }: { app?: App; isPane?: boolean; scale?: number }) {
  const icon = app ? <PluginIcon plugin={app} size={64} /> : <PlainIcon Icon={AppWindow} />
  const named = (
    <>
      {icon}
      <span className="line-clamp-2 px-1 text-center text-[13px] leading-tight font-medium text-foreground">
        {app?.name ?? 'App'}
      </span>
    </>
  )
  if (!isPane)
    return (
      <span
        aria-hidden
        className="pointer-events-none flex flex-none flex-col items-center justify-center gap-2 overflow-hidden"
        style={{ width: 112, height: 124, zoom: scale }}
      >
        {named}
      </span>
    )
  return (
    <span
      aria-hidden
      className="pointer-events-none flex flex-none gap-2 rounded-xl bg-card p-2 shadow-card"
      style={{ width: 272, height: 192, zoom: scale }}
    >
      <span className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-lg bg-primary/15 ring-2 ring-primary/60 ring-inset">
        {named}
      </span>
      {/* The page's widgets, two beside each other as they are next to an app. */}
      <span className="grid w-22 flex-none grid-cols-2 gap-2">
        {Array.from({ length: 8 }, (_, index) => (
          <span key={index} className="rounded-md bg-muted-foreground/20" />
        ))}
      </span>
    </span>
  )
}

/** What is being set up: a new app widget, with an app when it was found by name, or one that is on the page. */
export interface AppSetting {
  app?: string
  was?: AppItem | FrameItem
}

interface AppSettingsProps {
  /** Nothing closes the sheet. */
  setting?: AppSetting
  apps: App[]
  pages: LayoutPage[]
  /** The page it is on, or will be. */
  on: number
  onSave: (choice: AppChoice, was?: AppItem | FrameItem) => void
  onClose: () => void
  /** Back to choosing a kind of widget, for one that isn't on Home yet. */
  onBack: () => void
}

/** Which app a widget shows, and whether as its icon or running. Nothing changes on Home until Save. */
export function AppSettings({ setting, ...props }: AppSettingsProps) {
  return (
    <Sheet label="Widget settings" open={!!setting} onOpenChange={(open) => !open && props.onClose()}>
      {setting && <Form setting={setting} {...props} />}
    </Sheet>
  )
}

function Form({ setting, apps, pages, on, onSave, onClose, onBack }: AppSettingsProps & { setting: AppSetting }) {
  const { was } = setting
  const [id, setId] = useState(was?.type === 'frame' ? was.app : (was?.id ?? setting.app))
  // The size someone touched, or the one it has. Until there is either, it is the first that fits.
  const [asked, setAsked] = useState<boolean | undefined>(was && was.type === 'frame')
  const [isChoosing, setIsChoosing] = useState(false)
  const nameFor = (each: string) => apps.find((app) => app.id === each)?.name ?? nameOf(each)
  if (isChoosing)
    return (
      <AppPicker
        apps={apps}
        chosen={id}
        onBack={() => setIsChoosing(false)}
        onChoose={(app) => {
          setId(app)
          setIsChoosing(false)
        }}
      />
    )
  const fits = (isPane: boolean) => canShow(pages, on, { app: id, isPane }, was)
  const isPane = asked !== undefined && fits(asked) ? asked : !fits(false)
  const app = apps.find((each) => each.id === id)
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        if (id) onSave({ app: id, isPane }, was)
      }}
    >
      <SettingsBar title="App" isNew={!was} canSave={!!id && fits(isPane)} onClose={onClose} onBack={onBack} />
      <div className="flex-none border-t px-4 pt-4 pb-3">
        <Sizes>
          {[false, true].map((pane) => (
            <SizeButton
              key={String(pane)}
              name={pane ? APP_SIZES.pane : APP_SIZES.icon}
              isChosen={isPane === pane && fits(pane)}
              isDisabled={!fits(pane)}
              onChoose={() => setAsked(pane)}
            >
              <AppPreview app={app} isPane={pane} scale={0.7} />
            </SizeButton>
          ))}
        </Sizes>
        {id && !fits(false) && (
          <p className="mt-2 px-1 text-sm text-muted-foreground">
            The icon of {nameFor(id)} is already on this dashboard.
          </p>
        )}
        {!fits(true) && (
          <p className="mt-2 px-1 text-sm text-muted-foreground">This dashboard already has {MOST_FRAMES} panes.</p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Card>
          <Chooser
            title="App"
            line={id ? nameFor(id) : 'Which app the widget shows'}
            onChoose={() => setIsChoosing(true)}
          />
        </Card>
      </div>
    </form>
  )
}

interface AppPickerProps {
  apps: App[]
  chosen?: string
  onBack: () => void
  onChoose: (id: string) => void
}

/** The boat's apps, to search and pick from. */
function AppPicker({ apps, chosen, onBack, onChoose }: AppPickerProps) {
  const [query, setQuery] = useState('')
  const found = findApps(apps, query)
  return (
    <>
      <div className="flex flex-none items-center gap-1 p-3 pb-2">
        <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
          <ChevronLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <SearchField label="Search apps" value={query} onChange={setQuery} />
        </div>
      </div>
      <ul aria-label="Apps" className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]">
        {found.length ? (
          found.map((app) => (
            <li key={app.id} className="border-b border-border/60 last:border-0">
              <button
                type="button"
                aria-current={app.id === chosen || undefined}
                onClick={() => onChoose(app.id)}
                className="block w-full text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-muted"
              >
                <Row media={<PluginIcon plugin={app} />} title={app.name} />
              </button>
            </li>
          ))
        ) : (
          <Message title={apps.length ? 'No app matches' : 'No apps yet'} />
        )}
      </ul>
    </>
  )
}
