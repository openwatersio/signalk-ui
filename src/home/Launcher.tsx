import { useMemo, useState } from 'react'
import { cn } from 'cn'
import { Check, Plus, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Row } from '@/components/Card'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet, SheetClose } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { AddonIcon } from '@/addons/AddonIcon'
import { add, byLastUsed, isOn, remove } from './layout'
import { appPath, type App, type LayoutPage } from './model'

const ORDERS = { recent: 'Last used', name: 'Name' } as const
type Order = keyof typeof ORDERS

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

/** Every installed app, on Home or not: find one, open it, or put it on Home. */
export function Launcher({ open, onOpenChange, apps, pages, on = 0, lastUsed, onChange }: LauncherProps) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<Order>('recent')
  const navigate = useNavigate()
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const ordered = order === 'recent' ? byLastUsed(apps, lastUsed) : apps
    return ordered.filter((app) => words.every((word) => `${app.name} ${app.id}`.toLowerCase().includes(word)))
  }, [apps, lastUsed, order, query])
  return (
    <Sheet
      label="Apps"
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setQuery('')
      }}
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
                media={<AddonIcon addon={app} />}
                title={app.name}
                action={
                  onChange && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-pressed={isThere}
                      aria-label={`${app.name} on Home`}
                      title={isThere ? 'Remove from Home' : 'Add to Home'}
                      onClick={() => onChange(isThere ? remove(pages, app.id) : add(pages, app.id, on))}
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
    </Sheet>
  )
}
