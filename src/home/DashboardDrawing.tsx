import { useRef } from 'react'
import { cn } from 'cn'
import { PluginIcon } from '@/plugins/PluginIcon'
import { typeOf } from '@/widgets/catalog'
import { sizeOf, type Context } from '@/widgets/slots'
import { Widget } from '@/widgets/Widget'
import { arrangementOf, sizesOf } from './arrange'
import { besideFor, type Arrangement } from './FramePage'
import { GRID, SPANS } from './grid'
import type { App, LayoutItem, WidgetItem } from './model'
import { Panel } from './Panel'
import { COLUMNS, drawnAt, ROWS } from './places'
import { AROUND_EACH, LINES, NEW_SPACING } from './spacing'

/** How large each is before it is drawn smaller, about what a dashboard gets on such a screen, and how much smaller. */
const BOXES: Record<Arrangement, { width: number; height: number; scale: number }> = {
  placed: { width: 1000, height: 680, scale: 0.2 },
  side: { width: 760, height: 340, scale: 0.25 },
  panel: { width: 390, height: 700, scale: 0.24 }
}

interface DashboardDrawingProps {
  items: LayoutItem[]
  chart?: App
  context: Context
  arrangement: Arrangement
}

/**
 * A dashboard drawn as a picture of itself: its own widgets with what the boat reports, shrunk, and not for touching. An
 * app is its icon, since one that runs takes too much for a picture.
 */
export function DashboardDrawing({ items, chart, context, arrangement }: DashboardDrawingProps) {
  const { width, height, scale } = BOXES[arrangement]
  const over = useRef<HTMLDivElement>(null)
  const widgets = items.filter((item): item is WidgetItem => item.type === 'widget')
  const hasFrame = items.some(({ type }) => type === 'frame')
  const app = (
    <span className="flex size-full items-center justify-center rounded-[inherit] bg-primary/15">
      {chart && <PluginIcon plugin={chart} size={96} />}
    </span>
  )
  const { places } = arrangementOf({ items }, chart ? [chart] : [])
  const listed = (className: string) => (
    <ul className={className}>
      {widgets.map((item) => (
        <li key={item.id} className={cn('relative', AROUND_EACH, LINES, SPANS[sizeOf(item, typeOf(item.widget))])}>
          <Widget item={item} context={context} />
        </li>
      ))}
    </ul>
  )
  return (
    <span
      aria-hidden
      inert
      className="pointer-events-none block flex-none overflow-hidden rounded-lg bg-background ring-1 ring-foreground/10"
      style={{ width: width * scale, height: height * scale }}
    >
      <div
        data-spacing={NEW_SPACING}
        className="@container relative flex origin-top-left flex-col [--page-x:0rem]"
        style={{ width, height, transform: `scale(${scale})` }}
      >
        {arrangement === 'placed' ? (
          <div className="absolute inset-1">
            {items.map((item) => {
              const [column, row, w, h] = places.get(item.id) ?? [0, 0, 0, 0]
              return (
                <div
                  key={item.id}
                  className={cn('absolute', AROUND_EACH, LINES)}
                  style={{
                    left: `${(column / COLUMNS) * 100}%`,
                    top: `${(row / ROWS) * 100}%`,
                    width: `${(w / COLUMNS) * 100}%`,
                    height: `${(h / ROWS) * 100}%`
                  }}
                >
                  {item.type === 'widget' ? (
                    <Widget item={{ ...item, size: drawnAt([column, row, w, h], sizesOf(item)) }} context={context} />
                  ) : (
                    <div className="size-full overflow-hidden rounded-xl shadow-card">{app}</div>
                  )}
                </div>
              )
            })}
          </div>
        ) : hasFrame && arrangement === 'panel' ? (
          <>
            <div ref={over} className="min-h-0 flex-1">
              {app}
            </div>
            <Panel over={over} summary={widgets} context={context} isEditing={false}>
              {null}
            </Panel>
          </>
        ) : hasFrame ? (
          <div className="flex min-h-0 flex-1 p-1">
            <div className="min-w-0 flex-[2] overflow-hidden rounded-xl p-1">{app}</div>
            <div className="[container-type:size] min-w-0 flex-1">{listed(besideFor('side', NEW_SPACING))}</div>
          </div>
        ) : (
          <div className="p-1">{listed(cn(GRID[NEW_SPACING], '!m-0'))}</div>
        )}
      </div>
    </span>
  )
}
