import { useEffect, useRef } from 'react'
import { ChevronLeft, Plus } from 'lucide-react'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import type { Item } from '@/data/model'
import type { App, LayoutPage } from './model'
import { PageIcon } from './PageIcon'
import { itemsFor, PRESETS } from './presets'

interface AddDashboardProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly Item[]
  /** The chart app a dashboard with a chart is given. */
  chart?: App
  /** Adds an empty dashboard, or one made from a preset. */
  onAdd: (page?: Partial<LayoutPage>) => void
  /** Back to the widgets, which a dashboard is chosen among. */
  onBack: () => void
  /** The name of the one that was added, which has the focus next. */
  naming: () => HTMLElement | null
}

/**
 * The dashboards there are to add: an empty one to arrange by hand, and one from each preset that would have something to
 * show on this boat.
 */
export function AddDashboard({ open, onOpenChange, items, chart, onAdd, onBack, naming }: AddDashboardProps) {
  const hasAdded = useRef(false)
  useEffect(() => {
    if (open) hasAdded.current = false
  }, [open])
  const add = (page?: Partial<LayoutPage>) => {
    hasAdded.current = true
    onAdd(page)
  }
  /** Does nothing once one was added. The sheet then closes when that one shows, which can take a moment. */
  const unlessAdded = (act: () => void) => {
    if (!hasAdded.current) act()
  }
  const offered = open
    ? PRESETS.map((preset) => ({ preset, made: itemsFor(preset, items, chart) })).filter(({ made }) => made.length)
    : []
  const row =
    'flex w-full items-center gap-4 px-5 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'
  return (
    <Sheet
      label="Add a dashboard"
      open={open}
      onOpenChange={(next) => unlessAdded(() => onOpenChange(next))}
      finalFocus={() => (hasAdded.current && naming()) || true}
    >
      <div className="grid flex-none grid-cols-[1fr_auto_1fr] items-center gap-2 p-3">
        <Button variant="ghost" onClick={() => unlessAdded(onBack)} className="justify-self-start">
          <ChevronLeft className="size-5" />
          Widgets
        </Button>
        <h2 className="text-base font-semibold">Add a dashboard</h2>
      </div>
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <li>
          <button type="button" onClick={() => unlessAdded(add)} className={row}>
            <Plus className="size-6 flex-none text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium">Empty dashboard</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">Apps and widgets you arrange yourself.</span>
            </span>
          </button>
        </li>
        {offered.map(({ preset, made }) => (
          <li key={preset.preset}>
            <button
              type="button"
              onClick={() => unlessAdded(() => add({ name: preset.name, icon: preset.icon, items: made }))}
              className={row}
            >
              <PageIcon page={preset} className="size-6 flex-none text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium">{preset.name}</span>
                <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{preset.description}</span>
              </span>
              <span className="flex-none text-sm text-muted-foreground tabular-nums">{made.length} found</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
