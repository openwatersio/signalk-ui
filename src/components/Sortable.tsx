import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { isFocusTaken } from '@/home/menuFocus'

interface SortableListProps {
  /** What names each row, in order. Each row gives the same one to `useSortableRow`. */
  ids: string[]
  /** A row was dropped in another's place. Both count from 0. */
  onMove: (from: number, to: number) => void
  children: ReactNode
}

/** A list someone puts in order by dragging the handle on each row. */
export function SortableList({ ids, onMove, children }: SortableListProps) {
  // A press that doesn't move opens the handle's menu.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      // On the page, so what it adds for screen readers isn't taken for a row of the card.
      accessibility={{ container: document.body }}
      onDragEnd={({ active, over }) => {
        const from = ids.indexOf(String(active.id))
        const to = over ? ids.indexOf(String(over.id)) : -1
        // Either can be gone by now, when the list was read again during the drag.
        if (from >= 0 && to >= 0 && from !== to) onMove(from, to)
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}

/** What a row of a `SortableList` puts on itself, and what it gives its `MoveHandle`. */
export function useSortableRow(id: string, disabled = false) {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id,
    disabled
  })
  // Only up and down, so it stays in its card.
  const style: CSSProperties = { transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition }
  return { ref: setNodeRef, style, isDragging, grip: { setActivatorNodeRef, listeners } }
}

interface MoveHandleProps {
  /** What the row is called, for a screen reader. */
  name: string
  /** Where the row is, from 0. */
  index: number
  canUp: boolean
  canDown: boolean
  disabled?: boolean
  grip: ReturnType<typeof useSortableRow>['grip']
  onMove: (by: -1 | 1) => void
}

/** Drags its row, and opens a menu for those who can't drag. The up and down arrow keys move the row too. */
export function MoveHandle({ name, index, canUp, canDown, disabled, grip, onMove }: MoveHandleProps) {
  const [isOpen, setIsOpen] = useState(false)
  const handleRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  /** A key moved it, which can take the focus off its handle as the row is put in its new place. */
  const movedByKeyRef = useRef(false)
  useLayoutEffect(() => {
    if (movedByKeyRef.current) handleRef.current?.focus()
    movedByKeyRef.current = false
  }, [index])
  const keys: Record<string, -1 | 1 | undefined> = {
    ArrowUp: canUp ? -1 : undefined,
    ArrowDown: canDown ? 1 : undefined
  }
  return (
    <>
      <Button
        ref={(button) => {
          handleRef.current = button
          grip.setActivatorNodeRef(button)
        }}
        variant="ghost"
        size="icon"
        aria-label={`Move ${name}`}
        title="Move"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        disabled={disabled}
        className="flex-none cursor-grab touch-none"
        {...grip.listeners}
        // The drag itself takes the click that ends it.
        onClick={() => setIsOpen(true)}
        onKeyDown={(event) => {
          if (!(event.key in keys)) return
          event.preventDefault()
          const by = keys[event.key]
          if (!by) return
          movedByKeyRef.current = true
          onMove(by)
        }}
      >
        <GripVertical />
      </Button>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          align="end"
          anchor={handleRef}
          className="w-auto"
          ref={menuRef}
          // Not from another handle's menu, which can open while this one fades out.
          finalFocus={() => !isFocusTaken(menuRef.current) && handleRef.current}
          aria-label={`Move ${name}`}
        >
          <DropdownMenuItem disabled={!canUp} onClick={() => onMove(-1)}>
            <ArrowUp /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canDown} onClick={() => onMove(1)}>
            <ArrowDown /> Move down
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
