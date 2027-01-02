import { useMemo, useState } from 'react'
import { cn } from 'cn'
import { Check, Plus, X } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { Row } from '@/components/Card'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet, SheetClose } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { PluginIcon } from '@/plugins/PluginIcon'
import { dashboardLink, dashboardPlaces } from './dashboards'
import { byLastUsed, findApps, hasWords, isOn, putApp, remove } from './layout'
import { PageIcon } from './PageIcon'
import { appPath, type App, type LayoutPage } from './model'

const ORDERS = { recent: 'Last used', name: 'Name' } as const
type Order = keyof typeof ORDERS

const CHIP = cn(
  'h-9 rounded-full px-3.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50',
  'aria-pressed:bg-muted aria-pressed:text-foreground'
)

interface LauncherProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  apps: App[]
  pages: LayoutPage[]
  /** The page an app added here goes on. */
  on?: number
  lastUsed?: Record<string, number>
  /** Missing while Home can't be changed, and then the apps can only be opened. */
  onChange?: (pages: LayoutPage[]) => void
}

/** Every installed app, to find and open, or to put on Home. A search finds dashboards too. */
export function Launcher({ open, onOpenChange, apps, pages, on = 0, lastUsed, onChange }: LauncherProps) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<Order>('recent')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const found = useMemo(
    () => findApps(order === 'recent' ? byLastUsed(apps, lastUsed) : apps, query),
    [apps, lastUsed, order, query]
  )
  const places = useMemo(() => dashboardPlaces(pages), [pages])
  const dashboards = places.flatMap((place, index) =>
    query.trim() && hasWords(place.name, query) ? [{ ...place, ...dashboardLink(places, index, params), index }] : []
  )
  const close = () => {
    onOpenChange(false)
    setQuery('')
  }
  const openFirst = () => {
    const [dashboard] = dashboards
    if (!dashboard) return found[0] && void navigate(appPath(found[0].id))
    close()
    void navigate(dashboard.to, { state: dashboard.state })
  }
  return (
    <Sheet label="Search" open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <div className="flex flex-none items-center gap-2 p-3 pb-2">
        <div className="min-w-0 flex-1">
          <SearchField label="Search apps and dashboards" value={query} onChange={setQuery} onEnter={openFirst} />
        </div>
        <SheetClose render={<Button variant="ghost" size="icon" aria-label="Close" />}>
          <X />
        </SheetClose>
      </div>
      <div role="group" aria-label="Order" className="flex flex-none gap-1 px-3 pb-2">
        {Object.entries(ORDERS).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={order === value}
            onClick={() => setOrder(value as Order)}
            className={CHIP}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]">
        {dashboards.map(({ id, icon, name, to, state, index }) => (
          <Row
            key={id}
            to={to}
            state={state}
            onOpen={close}
            media={<PageIcon page={{ id, icon }} index={index} className="size-6 text-muted-foreground" />}
            title={name}
          />
        ))}
        {found.length
          ? found.map((app) => {
              const isThere = isOn(pages, app.id, on)
              return (
                <Row
                  key={app.id}
                  to={appPath(app.id)}
                  media={<PluginIcon plugin={app} />}
                  title={app.name}
                  action={
                    onChange && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-pressed={isThere}
                        aria-label={`${app.name} on this dashboard`}
                        title={isThere ? 'Remove from this dashboard' : 'Add to this dashboard'}
                        onClick={() =>
                          onChange(
                            isThere ? remove(pages, app.id, on) : putApp(pages, on, { app: app.id, isPane: false })
                          )
                        }
                      >
                        {isThere ? <Check className="text-primary" /> : <Plus />}
                      </Button>
                    )
                  }
                />
              )
            })
          : !dashboards.length && <Message title={apps.length ? 'Nothing matches' : 'No apps yet'} />}
      </div>
    </Sheet>
  )
}
