import { useState, type ReactNode } from 'react'
import { closestCenter, DndContext, DragOverlay, MeasuringStrategy } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { GripVertical } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useSharedDashboards } from './dashboards'
import { useHold } from './drag'

interface ArrangeMenuProps {
  /** The dashboards, from the top down. */
  ids: string[]
  /** The one that is dragged, as it is drawn under the finger. */
  draw: (id: string) => ReactNode
  children: ReactNode
}

/**
 * Lets the dashboards be dragged into another order while one is edited, in the side menu or in a phone's list of them.
 */
export function ArrangeMenu({ ids, draw, children }: ArrangeMenuProps) {
  const { arrange } = useSharedDashboards()
  const { sensors, pickUp, letGo } = useHold(true)
  const [dragged, setDragged] = useState<string>()
  const drop = () => {
    letGo()
    setDragged(undefined)
  }
  return (
    <DndContext
      sensors={sensors}
      // A phone's list opens after this does.
      measuring={{ droppable: { strategy: MeasuringStrategy.Always, frequency: 100 } }}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => {
        pickUp()
        setDragged(String(active.id))
      }}
      onDragCancel={drop}
      onDragEnd={({ active, over }) => {
        drop()
        if (over && over.id !== active.id) arrange?.(String(active.id), String(over.id))
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={!arrange}>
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
  const { arrange } = useSharedDashboards()
  const { setNodeRef, listeners, transform, transition, isDragging, items } = useSortable({ id })
  const spot = {
    ref: setNodeRef,
    // The browser's own drag of a link would take the press.
    draggable: arrange ? false : undefined,
    'data-draggable': arrange ? '' : undefined,
    ...listeners,
    style: { transform: CSS.Translate.toString(transform), transition },
    className: cn(
      arrange && 'cursor-grab touch-none select-none [-webkit-touch-callout:none]',
      isDragging && 'opacity-30'
    )
  }
  return { spot, hasHandle: !!arrange && items.length > 1 }
}

/** Says that a dashboard can be dragged. All of it can, so there is nothing small to aim at. */
export const Handle = ({ className }: { className?: string }) => (
  <GripVertical aria-hidden data-handle className={cn('flex-none text-muted-foreground', className)} />
)
