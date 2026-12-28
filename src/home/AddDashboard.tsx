import { useEffect, useId, useRef } from 'react'
import { ChevronLeft, Plus } from 'lucide-react'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import type { Item } from '@/data/model'
import type { Context } from '@/widgets/slots'
import { DashboardDrawing } from './DashboardDrawing'
import type { Arrangement } from './FramePage'
import type { App, LayoutPage } from './model'
import { NEW_SPACING } from './spacing'
import { dashboardsFor, TEMPLATES, withNewIds } from './templates'

interface AddDashboardProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly Item[]
  context: Context
  /** How this screen shows a dashboard, which is how each is drawn. */
  arrangement: Arrangement
  /** The apps on the boat, which Home has the icons of. */
  apps?: App[]
  /** The chart app a dashboard with a chart is given. */
  chart?: App
  /** Whether what the boat has could be read. Without it a template would be added with things missing, for good. */
  isKnown: boolean
  /** Adds these, and shows the first: an empty dashboard, or as many as hold what a template makes. */
  onAdd: (made: Partial<LayoutPage>[]) => void
  /** Back to the widgets, which a dashboard is chosen among. */
  onBack: () => void
  /** The name of the one that was added, which has the focus next. */
  naming: () => HTMLElement | null
}

/**
 * The dashboards there are to add: an empty one to arrange by hand, and one from each template that would have something to
 * show on this boat.
 */
export function AddDashboard({
  open,
  onOpenChange,
  items,
  context,
  arrangement,
  apps = [],
  chart,
  isKnown,
  onAdd,
  onBack,
  naming
}: AddDashboardProps) {
  const heading = useId()
  const hasAdded = useRef(false)
  useEffect(() => {
    if (open) hasAdded.current = false
  }, [open])
  const add = (made: Partial<LayoutPage>[]) => {
    hasAdded.current = true
    onAdd(made)
  }
  /** Does nothing once one was added. The sheet then closes when that one shows, which can take a moment. */
  const unlessAdded = (act: () => void) => {
    if (!hasAdded.current) act()
  }
  const offered =
    open && isKnown
      ? TEMPLATES.map((template) => ({ template, made: dashboardsFor(template, items, chart, apps) })).filter(
          ({ made }) => made.length
        )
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
      <div className="min-h-0 flex-1 overflow-y-auto border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => unlessAdded(() => add([{}]))} className={row}>
          <Plus className="size-6 flex-none text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-medium">Empty dashboard</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">Apps and widgets you arrange yourself.</span>
          </span>
        </button>
        {offered.length > 0 && (
          <section aria-labelledby={heading} className="border-t">
            <h3 id={heading} className="px-5 pt-5 pb-2 text-base font-semibold">
              Templates
            </h3>
            <ul className="divide-y">
              {offered.map(({ template, made }) => (
                <li key={template.id}>
                  <button
                    type="button"
                    onClick={() =>
                      unlessAdded(() =>
                        add(
                          made.map((items, index) => ({
                            ...(!index && { name: template.name, icon: template.icon }),
                            items: withNewIds(items)
                          }))
                        )
                      )
                    }
                    className={row}
                  >
                    <DashboardDrawing
                      items={made[0]!}
                      apps={apps}
                      spacing={NEW_SPACING}
                      context={context}
                      arrangement={arrangement}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-medium">{template.name}</span>
                      <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">
                        {template.description}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}
