import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { closestCenter, DndContext, DragOverlay, MeasuringStrategy, pointerWithin, useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { GripVertical } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useSharedDashboards } from './dashboards'
import { useHold } from './drag'

const phone = matchMedia('(width < 48rem)')
const watch = (changed: () => void) => {
  phone.addEventListener('change', changed)
  return () => phone.removeEventListener('change', changed)
}
/** Whether the menu is a phone's bar, as `md:` has it. */
export const useIsBar = () => useSyncExternalStore(watch, () => phone.matches)

const MORE = 'more'

interface ArrangeMenuProps {
  /** The dashboards, in order. */
  ids: string[]
  /** Something is held over More, which opens it. */
  onMore: () => void
  /** The one that is dragged, as it is drawn under the finger. */
  draw: (id: string) => ReactNode
  children: ReactNode
}

/**
 * Lets the dashboards in the main menu be dragged into another order while one is edited, on a phone between its bar and
 * More too.
 */
export function ArrangeMenu({ ids, onMore, draw, children }: ArrangeMenuProps) {
  const { arrange } = useSharedDashboards()
  const isBar = useIsBar()
  const { sensors, pickUp, letGo } = useHold(true)
  const [dragged, setDragged] = useState<string>()
  const drop = () => {
    letGo()
    setDragged(undefined)
  }
  return (
    <DndContext
      sensors={sensors}
      // More can open while one is held.
      measuring={{ droppable: { strategy: MeasuringStrategy.Always, frequency: 100 } }}
      collisionDetection={isBar ? pointerWithin : closestCenter}
      onDragStart={({ active }) => {
        pickUp()
        setDragged(String(active.id))
      }}
      onDragOver={({ over }) => over?.id === MORE && onMore()}
      onDragCancel={drop}
      onDragEnd={({ active, over }) => {
        drop()
        if (over && over.id !== MORE && over.id !== active.id) arrange?.(String(active.id), String(over.id))
      }}
    >
      {/* A phone's bar and More run in different directions, so there the place it will have is marked instead. */}
      <SortableContext items={ids} strategy={isBar ? () => null : verticalListSortingStrategy} disabled={!arrange}>
        {children}
      </SortableContext>
      {createPortal(
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="flex size-full cursor-grabbing items-center rounded-xl bg-popover px-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 *:w-full">
              {draw(dragged)}
            </div>
          )}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

/** What a dashboard's place in the menu needs to be dragged, and to be dropped on. */
export function useArranged(id: string) {
  const isBar = useIsBar()
  const { arrange } = useSharedDashboards()
  const { setNodeRef, listeners, transform, transition, isDragging, isOver, items } = useSortable({ id })
  const spot = {
    ref: setNodeRef,
    // The browser's own drag of a link would take the press.
    draggable: arrange ? false : undefined,
    'data-draggable': arrange ? '' : undefined,
    ...listeners,
    style: isBar ? undefined : { transform: CSS.Translate.toString(transform), transition },
    className: cn(
      arrange && 'cursor-grab touch-none select-none [-webkit-touch-callout:none]',
      isDragging && 'opacity-30',
      isBar && isOver && !isDragging && 'rounded-xl bg-primary/15 ring-2 ring-primary ring-inset'
    )
  }
  return { spot, hasHandle: !!arrange && items.length > 1 }
}

/** Says that a dashboard can be dragged. All of it can, since a phone's bar has no room for a handle to aim at. */
export const Handle = ({ className }: { className?: string }) => (
  <GripVertical aria-hidden data-handle className={cn('flex-none text-muted-foreground', className)} />
)

/** For the button that opens More. */
export const useMoreSpot = () => useDroppable({ id: MORE }).setNodeRef
