import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { closestCenter, DndContext, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react'
import { Confirm } from '@/components/Confirm'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useSharedDashboards } from './dashboards'
import { changePage, movePage, pageIds, pageName, removePage } from './layout'
import type { LayoutPage } from './model'
import { IconChoice } from './PageIcon'

interface EditDashboardsProps {
  open: boolean
  pages: LayoutPage[]
  isChanged: boolean
  onChange: (pages: LayoutPage[]) => void
  onAdd: () => void
  onCancel: () => void
  /** Saves the changes, or asks an admin whom they are for. */
  done: ReactNode
  /** What opens over the list, which a touch in it isn't outside of. */
  children?: ReactNode
}

/**
 * Every dashboard in one list, to name, order, remove and add them. It leaves the menu in view, which follows each
 * change. See docs/specs/navigation.md.
 */
export function EditDashboards({
  open,
  pages,
  isChanged,
  onChange,
  onAdd,
  onCancel,
  done,
  children
}: EditDashboardsProps) {
  const { room } = useSharedDashboards()
  const [removing, setRemoving] = useState<number>()
  // Letting go of a handle is also a click on it, which isn't a touch.
  const dragged = useRef(false)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 6 } })
  )
  const ids = pageIds(pages)
  const drop = (index: number) => onChange(removePage(pages, index))
  const count = useRef(pages.length)
  const list = useRef<HTMLUListElement>(null)
  // One that was added is at the end, which can be out of sight.
  useEffect(() => {
    if (open && pages.length > count.current) list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
    count.current = pages.length
  }, [open, pages.length])
  return (
    <Dialog.Root
      open={open}
      // A touch outside or Escape would lose what was changed, so they only close it when there is nothing to lose.
      onOpenChange={(next) => !next && !isChanged && onCancel()}
    >
      <Dialog.Portal container={room} className="absolute inset-0 z-40">
        <Dialog.Backdrop className="absolute inset-0 bg-black/20 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Popup
          aria-label="Edit dashboards"
          className="absolute inset-x-0 bottom-0 flex max-h-[calc(100%-2.5rem)] flex-col rounded-t-card bg-popover text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none md:top-[max(1rem,8vh)] md:bottom-auto md:mx-auto md:max-h-[min(calc(100%-2rem),80vh)] md:w-[calc(100%-2rem)] md:max-w-lg md:rounded-card data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        >
          <div className="flex flex-none items-center gap-2 p-3 pl-5">
            <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Edit dashboards</h2>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            {done}
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={() => (dragged.current = true)}
            onDragCancel={() => (dragged.current = false)}
            onDragEnd={({ active, over }) => {
              setTimeout(() => (dragged.current = false))
              const [from, to] = [ids.indexOf(String(active.id)), over ? ids.indexOf(String(over.id)) : -1]
              if (from >= 0 && to >= 0 && from !== to) onChange(movePage(pages, from, to))
            }}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ul ref={list} className="min-h-0 flex-1 divide-y overflow-y-auto border-y">
                {pages.map((page, index) => (
                  <Row
                    key={ids[index]}
                    id={ids[index]!}
                    page={page}
                    index={index}
                    onChange={(change) => onChange(changePage(pages, index, change))}
                    // The last one left stays, since Home always has one.
                    onRemove={
                      pages.length > 1 ? () => (page.items.length ? setRemoving(index) : drop(index)) : undefined
                    }
                    onUp={index > 0 ? () => onChange(movePage(pages, index, index - 1)) : undefined}
                    onDown={index < pages.length - 1 ? () => onChange(movePage(pages, index, index + 1)) : undefined}
                    isDragged={() => dragged.current}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <button
            type="button"
            onClick={onAdd}
            className="flex min-h-15 flex-none items-center gap-2 rounded-b-card px-4 text-left text-base font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-md:rounded-none"
          >
            <span className="flex size-11 flex-none items-center justify-center">
              <Plus className="size-6" />
            </span>
            <span className="px-3">Add a dashboard</span>
          </button>
          <Confirm
            open={removing !== undefined}
            title={`Remove ${removing === undefined ? '' : pageName(pages[removing], removing)}?`}
            action="Remove dashboard"
            destructive
            onConfirm={() => removing !== undefined && drop(removing)}
            onClose={() => setRemoving(undefined)}
          >
            Everything on it goes with it. Apps stay installed, and can be found by searching.
          </Confirm>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface RowProps {
  id: string
  page: LayoutPage
  index: number
  /** Only what was changed, so a name or icon this version can't show stays as it was saved. */
  onChange: (change: { name?: string; icon?: string }) => void
  /** Missing for the last one left. */
  onRemove?: () => void
  /** Missing where it can't move that way. */
  onUp?: () => void
  onDown?: () => void
  isDragged: () => boolean
}

const BUTTON =
  'flex size-11 flex-none items-center justify-center rounded-xl text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-35'

function Row({ id, page, index, onChange, onRemove, onUp, onDown, isDragged }: RowProps) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const [isOpen, setIsOpen] = useState(false)
  const handle = useRef<HTMLButtonElement>(null)
  // What is typed is kept as typed. The saved name is trimmed, and would take a space away as it is typed.
  const [typed, setTyped] = useState(typeof page.name === 'string' ? page.name : '')
  const name = pageName(page, index)
  // A dashboard that is moved gets the name it had by its place.
  const saved = typeof page.name === 'string' ? page.name : ''
  const value = typed.trim() === saved.trim() ? typed : saved
  return (
    <li
      ref={setNodeRef}
      // It moves up and down its list, and never out of it.
      style={{ transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition }}
      className={cn('flex items-center gap-2 bg-popover px-4 py-2', isDragging && 'relative z-10 shadow-card')}
    >
      <IconChoice page={page} index={index} onChange={(icon) => onChange({ icon })} />
      <input
        aria-label="Dashboard name"
        value={value}
        placeholder={pageName(undefined, index)}
        maxLength={40}
        autoComplete="off"
        enterKeyHint="done"
        className="h-11 min-w-0 flex-1 rounded-xl bg-muted px-3 text-base font-semibold outline-none placeholder:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        onChange={(event) => {
          setTyped(event.target.value)
          onChange({ name: event.target.value })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <button
        type="button"
        aria-label={`Remove ${name}`}
        title={`Remove ${name}`}
        disabled={!onRemove}
        onClick={onRemove}
        className={BUTTON}
      >
        <Trash2 className="size-5" />
      </button>
      <button
        ref={(element) => {
          handle.current = element
          setActivatorNodeRef(element)
        }}
        type="button"
        aria-label={`Move ${name}`}
        title={`Move ${name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className={cn(BUTTON, 'cursor-grab touch-none')}
        {...listeners}
        onClick={() => !isDragged() && setIsOpen(true)}
      >
        <GripVertical className="size-5" />
      </button>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent align="end" anchor={handle} finalFocus={handle} aria-label={`Move ${name}`}>
          <DropdownMenuItem disabled={!onUp} onClick={onUp}>
            <ArrowUp /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onDown} onClick={onDown}>
            <ArrowDown /> Move down
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
