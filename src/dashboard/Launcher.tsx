import { useMemo, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { cn } from 'cn'
import { Check, Plus, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Row } from '@/components/Card'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Button } from '@/components/ui/button'
import { ExtensionIcon } from '@/extensions/ExtensionIcon'
import { add, byLastUsed, isOn, remove } from './layout'
import { appPath, type App, type DashboardPage } from './model'

const ORDERS = { recent: 'Last used', name: 'Name' } as const
type Order = keyof typeof ORDERS

interface LauncherProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  apps: App[]
  pages: DashboardPage[]
  lastUsed?: Record<string, number>
  /** Missing while the Dashboard can't be changed, and then the apps can only be opened. */
  onChange?: (pages: DashboardPage[]) => void
}

/** Every installed app, on the Dashboard or not: find one, open it, or put it on the Dashboard. */
export function Launcher({ open, onOpenChange, apps, pages, lastUsed, onChange }: LauncherProps) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<Order>('recent')
  const navigate = useNavigate()
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const ordered = order === 'recent' ? byLastUsed(apps, lastUsed) : apps
    return ordered.filter((app) => words.every((word) => `${app.name} ${app.id}`.toLowerCase().includes(word)))
  }, [apps, lastUsed, order, query])
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setQuery('')
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Popup
          aria-label="Apps"
          className="fixed inset-x-0 top-10 bottom-0 z-50 flex flex-col rounded-t-card bg-popover text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:top-[10vh] sm:bottom-auto sm:mx-auto sm:max-h-[75vh] sm:w-full sm:max-w-lg sm:rounded-card data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        >
          <div className="flex flex-none items-center gap-2 p-3 pb-2">
            <div className="min-w-0 flex-1">
              <SearchField
                label="Search apps"
                value={query}
                onChange={setQuery}
                onEnter={() => found[0] && void navigate(appPath(found[0].id))}
              />
            </div>
            <Dialog.Close render={<Button variant="ghost" size="icon" aria-label="Close" />}>
              <X />
            </Dialog.Close>
          </div>
          <div role="group" aria-label="Order" className="flex flex-none gap-1 px-3 pb-2">
            {Object.entries(ORDERS).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={order === value}
                onClick={() => setOrder(value as Order)}
                className={cn(
                  'h-9 rounded-full px-3.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50',
                  'aria-pressed:bg-muted aria-pressed:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]">
            {found.length ? (
              found.map((app) => {
                const isThere = isOn(pages, app.id)
                return (
                  <Row
                    key={app.id}
                    to={appPath(app.id)}
                    media={<ExtensionIcon extension={app} />}
                    title={app.name}
                    action={
                      onChange && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-pressed={isThere}
                          aria-label={`${app.name} on the Dashboard`}
                          title={isThere ? 'Remove from the Dashboard' : 'Add to the Dashboard'}
                          onClick={() => onChange(isThere ? remove(pages, app.id) : add(pages, app.id))}
                        >
                          {isThere ? <Check className="text-primary" /> : <Plus />}
                        </Button>
                      )
                    }
                  />
                )
              })
            ) : (
              <Message title={apps.length ? 'No app matches' : 'No apps yet'} />
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
