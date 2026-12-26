import { useState } from 'react'
import { AppWindow, ChevronLeft } from 'lucide-react'
import { AddonIcon } from '@/addons/AddonIcon'
import { nameOf } from '@/addons/model'
import { Card, Row } from '@/components/Card'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { Chooser, SettingsBar, SizeButton, Sizes } from '@/widgets/WidgetSettings'
import { canShow, findApps, frameOn, type AppChoice } from './layout'
import type { App, AppItem, FrameItem, LayoutPage } from './model'

/** An app on Home is its icon, or the app itself running in its place. */
export const APP_SIZES = { icon: 'Icon', large: 'Large' }

/** An app at one of its sizes, as a picture: its icon, or a page with the app as its largest pane. The app isn't run for it. */
export function AppPreview({ app, isLarge, scale = 1 }: { app?: App; isLarge?: boolean; scale?: number }) {
  const icon = app ? (
    <AddonIcon addon={app} size={64} />
  ) : (
    <span
      style={{ width: 64, height: 64, borderRadius: 14 }}
      className="flex items-center justify-center bg-primary text-primary-foreground"
    >
      <AppWindow className="size-8" />
    </span>
  )
  const named = (
    <>
      {icon}
      <span className="line-clamp-2 px-1 text-center text-[13px] leading-tight font-medium text-foreground">
        {app?.name ?? 'App'}
      </span>
    </>
  )
  if (!isLarge)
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
  const fits = (isLarge: boolean) => canShow(pages, on, { app: id, isLarge }, was)
  const isLarge = asked !== undefined && fits(asked) ? asked : !fits(false)
  const other = frameOn(pages, on)
  const app = apps.find((each) => each.id === id)
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        if (id) onSave({ app: id, isLarge }, was)
      }}
    >
      <SettingsBar title="App" isNew={!was} canSave={!!id && fits(isLarge)} onClose={onClose} onBack={onBack} />
      <div className="flex-none border-t px-4 pt-4 pb-3">
        <Sizes>
          {[false, true].map((large) => (
            <SizeButton
              key={String(large)}
              name={large ? APP_SIZES.large : APP_SIZES.icon}
              isChosen={isLarge === large && fits(large)}
              isDisabled={!fits(large)}
              onChoose={() => setAsked(large)}
            >
              <AppPreview app={app} isLarge={large} scale={0.7} />
            </SizeButton>
          ))}
        </Sizes>
        {id && !fits(false) && (
          <p className="mt-2 px-1 text-sm text-muted-foreground">The icon of {nameFor(id)} is already on this page.</p>
        )}
        {!fits(true) && other && (
          <p className="mt-2 px-1 text-sm text-muted-foreground">
            This page has room for one large app, and has {nameFor(other.app)}.
          </p>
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
                <Row media={<AddonIcon addon={app} />} title={app.name} />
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
