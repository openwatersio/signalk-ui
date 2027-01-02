import { cn } from 'cn'
import { PluginIcon } from '@/plugins/PluginIcon'
import { typeOf } from '@/widgets/catalog'
import { sizeOf, type Context } from '@/widgets/slots'
import { Widget } from '@/widgets/Widget'
import { arrangementOf, sizesOf } from './arrange'
import { percent } from './Board'
import { besideFor, type Arrangement } from './FramePage'
import { GRID, SPANS } from './grid'
import type { App, LayoutItem, WidgetItem } from './model'
import { Summary } from './Panel'
import { drawnAt, rowsOf, WIDE } from './places'
import { openSides } from './lines'
import { AROUND_EACH, LINES, type Spacing } from './spacing'

/** How large each is before it is drawn smaller, about what a dashboard gets on such a screen, and how much smaller. */
const BOXES: Record<Arrangement, { width: number; height: number; scale: number }> = {
  placed: { width: 1000, height: 680, scale: 0.2 },
  side: { width: 760, height: 340, scale: 0.25 },
  panel: { width: 390, height: 700, scale: 0.24 }
}

/** Half the space there is between two things, as on the page. */
const EDGE: Record<Spacing, string> = { none: '', tight: 'p-1', loose: 'p-2' }

interface DashboardDrawingProps {
  items: LayoutItem[]
  /** The app that runs on it. */
  app?: App
  spacing: Spacing
  context: Context
  arrangement: Arrangement
}

/**
 * A dashboard drawn as a picture of itself: its own widgets with what the boat reports, shrunk, and not for touching. An
 * app is its icon, since one that runs takes too much for a picture.
 */
export function DashboardDrawing({ items, app, spacing, context, arrangement }: DashboardDrawingProps) {
  const { height, scale, ...box } = BOXES[arrangement]
  // A narrow phone has room for fewer beside each other.
  const width = Math.min(box.width, innerWidth)
  const widgets = items.filter((item): item is WidgetItem => item.type === 'widget')
  const hasFrame = items.some(({ type }) => type === 'frame')
  const pane = (
    <span className="flex size-full items-center justify-center rounded-xl bg-primary/15 in-data-[spacing=none]:rounded-none">
      {app && <PluginIcon plugin={app} size={96} />}
    </span>
  )
  const { places, icons } = arrangementOf({ items }, app ? [app] : [], WIDE)
  const edged = [...places].flatMap(([id, place]) => (icons.has(id) ? [] : [place]))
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
      <span
        data-spacing={spacing}
        className="@container flex origin-top-left flex-col [--page-x:0rem]"
        style={{ width, height, transform: `scale(${scale})` }}
      >
        {arrangement === 'placed' ? (
          <span className={cn('relative flex-1', EDGE[spacing])}>
            <span className="relative block size-full">
              {[...places].map(([id, place]) => {
                const item = widgets.find((widget) => widget.id === id)
                return (
                  <span
                    key={id}
                    style={percent(place, rowsOf(places, WIDE), WIDE.columns)}
                    data-sides={openSides(place, edged)}
                    className={cn(AROUND_EACH, LINES)}
                  >
                    {item ? <Widget item={{ ...item, size: drawnAt(place, sizesOf(item)) }} context={context} /> : pane}
                  </span>
                )
              })}
            </span>
          </span>
        ) : !hasFrame ? (
          <span className={cn('block', EDGE[spacing])}>{listed(cn(GRID[spacing], 'm-0'))}</span>
        ) : arrangement === 'side' ? (
          <span className={cn('flex min-h-0 flex-1', EDGE[spacing])}>
            <span className={cn('relative min-w-0 flex-[2]', AROUND_EACH, LINES)}>{pane}</span>
            {!!widgets.length && (
              <span className="[container-type:size] min-w-0 flex-1">{listed(besideFor('side', spacing))}</span>
            )}
          </span>
        ) : (
          <>
            <span className="min-h-0 flex-1 [&>span]:rounded-none">{pane}</span>
            {/* The panel, closed. */}
            {!!widgets.length && (
              <span className="block bg-(--solid) pt-6">
                <Summary items={widgets} context={context} isHidden={false} opacity={1} onOpen={() => {}} />
              </span>
            )}
          </>
        )}
      </span>
    </span>
  )
}
