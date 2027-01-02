import {
  createContext,
  useContext,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject
} from 'react'
import { DndContext, useDraggable, type Modifier } from '@dnd-kit/core'
import { cn } from 'cn'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FoldHorizontal,
  FoldVertical,
  UnfoldHorizontal,
  UnfoldVertical,
  type LucideIcon
} from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { AROUND_EACH } from './spacing'
import { useHold } from './drag'
import { ALL_SIDES, openSides, sheetOn } from './lines'
import {
  moveNear,
  resize,
  rowsOf,
  step,
  stretch,
  stretched,
  type Grid,
  type Edges,
  type Place,
  type Places,
  type Stretch,
  type Way
} from './places'

/** Where everything on a dashboard is, and how it is changed. */
export interface Arranging {
  places: Places
  grid: Grid
  mins: ReadonlyMap<string, readonly [number, number]>
  /** What has no edge of its own, so no line. */
  icons: ReadonlySet<string>
  isEditing: boolean
  /** Starts editing, when something held is picked up. Missing while Home can't be changed. */
  onEdit?: () => void
  onChange: (places: Places) => void
}

interface Doing {
  id: string
  isDrag: boolean
  places: Places
  grid: Grid
}

const BoardContext = createContext<
  | (Arranging & {
      /** Where everything is apart from what is being done to it. */
      saved: Places
      box: RefObject<HTMLDivElement | null>
      rows: number
      doing?: Doing
      setDoing: (doing?: Doing) => void
    })
  | undefined
>(undefined)

/** Where a place is on a board with this many rows. */
export const percent = ([column, row, width, height]: Place, rows: number, columns: number): CSSProperties => ({
  position: 'absolute',
  left: `${(column / columns) * 100}%`,
  top: `${(row / rows) * 100}%`,
  width: `${(width / columns) * 100}%`,
  height: `${(height / rows) * 100}%`
})

interface BoardProps {
  /** Missing where a dashboard isn't shown as it was arranged, as on a phone. What is inside then lays itself out. */
  arranging?: Arranging
  box?: RefObject<HTMLDivElement | null>
  /** The least a row can be, in rem. */
  least?: number
  className?: string
  children: ReactNode
}

/** What a row needs to be read, in rem, with a screenful of them still fitting a small tablet held either way. */
const LEAST_ROW = 6

/**
 * The grid of a dashboard, where each thing has a place. It is the same element with and without `arranging`, since an
 * app inside would start over in another.
 */
export function Board({ arranging, box: given, least, className, children }: BoardProps) {
  const own = useRef<HTMLDivElement>(null)
  const box = given ?? own
  const [doing, setDoing] = useState<Doing>()
  // Escape can end editing with an edge still held, and its handle is gone before it is let go of.
  if (doing && !doing.isDrag && !arranging?.isEditing) setDoing(undefined)
  // A screen turned meanwhile has another grid, where these places mean nothing.
  if (doing && doing.grid !== arranging?.grid) setDoing(undefined)
  const { sensors, pickUp, letGo } = useHold(!!arranging?.isEditing, arranging?.onEdit)
  const places = doing?.places ?? arranging?.places
  // It doesn't get shorter under something that is being dragged.
  const grid = arranging?.grid
  const rows = arranging && grid ? Math.max(rowsOf(arranging.places, grid), rowsOf(places!, grid)) : 0
  // Past an edge it would widen the page, which then scrolls sideways under the finger.
  const keepInside: Modifier = ({ active, transform }) => {
    const was = arranging?.places.get(String(active?.id))
    if (!arranging || !was || !box.current) return transform
    const cell = box.current.offsetWidth / arranging.grid.columns
    const right = arranging.grid.columns - was[0] - was[2]
    return { ...transform, x: Math.max(-was[0] * cell, Math.min(transform.x, right * cell)) }
  }
  const landing = doing?.isDrag && doing.places.get(doing.id)
  return (
    <BoardContext
      value={arranging && { ...arranging, saved: arranging.places, places: places!, box, rows, doing, setDoing }}
    >
      <DndContext
        sensors={sensors}
        modifiers={[keepInside]}
        // Only up and down: what wiggles at the side is a little over it, and that would be scrolled to.
        autoScroll={{ threshold: { x: 0, y: 0.2 } }}
        onDragStart={({ active }) => {
          pickUp()
          if (arranging)
            setDoing({ id: String(active.id), isDrag: true, places: arranging.places, grid: arranging.grid })
        }}
        onDragMove={({ active, delta }) => {
          const was = arranging?.places.get(String(active.id))
          if (!arranging || !was || !box.current) return
          const column = Math.round(was[0] + (delta.x / box.current.offsetWidth) * arranging.grid.columns)
          const row = Math.round(was[1] + (delta.y / box.current.offsetHeight) * rows)
          const next = moveNear(arranging.places, String(active.id), column, row, arranging.mins, arranging.grid)
          // Where there is no room, it lands where it last could.
          if (next) setDoing({ id: String(active.id), isDrag: true, places: next, grid: arranging.grid })
        }}
        onDragCancel={() => {
          letGo()
          setDoing(undefined)
        }}
        onDragEnd={() => {
          letGo()
          if (doing && arranging && !isSame(doing.places, arranging.places)) arranging.onChange(doing.places)
          setDoing(undefined)
        }}
      >
        <div
          ref={box}
          data-board={arranging && ''}
          style={grid && { minHeight: `${rows * (least ?? LEAST_ROW)}rem` }}
          className={cn('relative', className)}
        >
          {doing && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 text-foreground/15"
              style={{
                backgroundImage:
                  'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
                backgroundSize: `calc(100% / ${grid?.columns}) calc(100% / ${rows})`
              }}
            />
          )}
          {children}
          {landing && (
            <div
              aria-hidden
              data-landing
              style={percent(landing, rows, grid!.columns)}
              className={cn(
                'pointer-events-none z-10 transition-[left,top] duration-150 motion-reduce:transition-none',
                AROUND_EACH
              )}
            >
              <div className="size-full rounded-xl bg-primary/15 ring-2 ring-primary ring-inset in-data-[spacing=none]:rounded-none" />
            </div>
          )}
        </div>
      </DndContext>
    </BoardContext>
  )
}

const edged = ({ places, icons }: Pick<Arranging, 'places' | 'icons'>) =>
  [...places].flatMap(([id, place]) => (icons.has(id) ? [] : [place]))

/** One sheet of glass behind widgets on a board, for the list they are in. It goes along when they make way. */
export function useSheet(ids: readonly string[]) {
  const board = useContext(BoardContext)
  if (!board) return {}
  const places = ids.flatMap((id) => (board.places.has(id) ? [board.places.get(id)!] : []))
  return { style: sheetOn(places, board.rows, board.grid.columns), 'data-sheet': board.doing ? 'moving' : '' }
}

const isSame = (a: Places, b: Places) =>
  [...a].every(([id, place]) => b.get(id)?.every((each, index) => each === place[index]))

/** One thing on a board: where it is, what picks it up, and what changes its place without a drag. */
export function useSpot(id: string) {
  const board = useContext(BoardContext)
  const { listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
    disabled: !board || (!board.isEditing && !board.onEdit)
  })
  const place = board?.places.get(id)
  // What is dragged stays where it was and moves with the finger. The outline is where it will land.
  const at = isDragging ? board?.saved.get(id) : place
  return {
    setNodeRef,
    listeners,
    isDragging,
    place,
    grid: board?.grid,
    // Picked up, it is beside nothing.
    open: isDragging ? ALL_SIDES : board && place ? openSides(place, edged(board)) : undefined,
    style:
      board && at
        ? {
            ...percent(at, board.rows, board.grid.columns),
            transform: isDragging && transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined
          }
        : undefined,
    className: cn(
      isDragging && 'z-20',
      // Those that make way glide there. Nothing glides when it is let go of, since it is there already.
      board?.doing && !isDragging && 'transition-[left,top,width,height] duration-150 motion-reduce:transition-none'
    )
  }
}

const HANDLES: { edges: Edges; className: string }[] = [
  { edges: { left: true }, className: 'inset-y-4 left-0 w-3.5 cursor-ew-resize' },
  { edges: { right: true }, className: 'inset-y-4 right-0 w-3.5 cursor-ew-resize' },
  { edges: { top: true }, className: 'inset-x-4 top-0 h-3.5 cursor-ns-resize' },
  { edges: { bottom: true }, className: 'inset-x-4 bottom-0 h-3.5 cursor-ns-resize' },
  { edges: { top: true, right: true }, className: 'top-0 right-0 size-5 cursor-nesw-resize' },
  { edges: { bottom: true, left: true }, className: 'bottom-0 left-0 size-5 cursor-nesw-resize' }
]
const CORNER: Edges = { right: true, bottom: true }

/** The edges and corners of something that is being arranged, to drag it to another size. The corner that shows says so. */
export function ResizeHandles({ id }: { id: string }) {
  const board = useContext(BoardContext)
  const start = useRef<{ x: number; y: number; pointer: number; places: Places; grid: Grid; edges: Edges }>(undefined)
  if (!board?.isEditing || (board.doing && board.doing.id !== id) || board.doing?.isDrag) return null
  const { box, rows, grid, mins, onChange, doing, setDoing } = board
  const on = (edges: Edges) => ({
    onPointerDown: (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = {
        x: event.clientX,
        y: event.clientY,
        pointer: event.pointerId,
        places: board.places,
        grid,
        edges
      }
    },
    // The drag library listens for these, and would pick the whole thing up.
    onMouseDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
    onTouchStart: (event: { stopPropagation: () => void }) => event.stopPropagation(),
    onPointerMove: (event: PointerEvent) => {
      const began = start.current
      const was = began?.places.get(id)
      if (!began || !was || began.pointer !== event.pointerId || began.grid !== grid || !box.current) return
      const across = Math.round(((event.clientX - began.x) / box.current.offsetWidth) * grid.columns)
      const down = Math.round(((event.clientY - began.y) / box.current.offsetHeight) * rows)
      const target = stretched(was, began.edges, [across, down], mins.get(id) ?? [1, 1], rows, grid)
      const next = resize(began.places, id, target, mins, grid)
      if (next) setDoing({ id, isDrag: false, places: next, grid })
    },
    onPointerUp: () => {
      const began = start.current
      start.current = undefined
      if (doing && began && !isSame(doing.places, began.places)) onChange(doing.places)
      setDoing(undefined)
    },
    onPointerCancel: () => {
      start.current = undefined
      setDoing(undefined)
    }
  })
  return (
    <>
      {HANDLES.map(({ edges, className }) => (
        <span key={className} {...on(edges)} className={cn('absolute z-10 touch-none', className)} />
      ))}
      <span
        {...on(CORNER)}
        data-resize
        className="absolute right-0 bottom-0 z-10 flex size-8 cursor-nwse-resize touch-none items-end justify-end p-1 in-data-[spacing=loose]:size-9 in-data-[spacing=loose]:p-2"
      >
        <span className="size-4 rounded-br-lg border-r-4 border-b-4 border-foreground/60" />
      </span>
    </>
  )
}

const MOVES: { way: Way; label: string; Icon: LucideIcon }[] = [
  { way: 'left', label: 'Move left', Icon: ArrowLeft },
  { way: 'up', label: 'Move up', Icon: ArrowUp },
  { way: 'down', label: 'Move down', Icon: ArrowDown },
  { way: 'right', label: 'Move right', Icon: ArrowRight }
]
const STRETCHES: { how: Stretch; label: string; Icon: LucideIcon }[] = [
  { how: 'narrower', label: 'Narrower', Icon: FoldHorizontal },
  { how: 'wider', label: 'Wider', Icon: UnfoldHorizontal },
  { how: 'shorter', label: 'Shorter', Icon: FoldVertical },
  { how: 'taller', label: 'Taller', Icon: UnfoldVertical }
]

/** What a drag does, in steps, for a menu. The menu stays open, since it often takes several. */
export function Steps({ id, hasSizes = true }: { id: string; hasSizes?: boolean }) {
  const board = useContext(BoardContext)
  if (!board) return null
  const { places, grid, mins, onChange } = board
  const item = (label: string, Icon: LucideIcon, next?: Places) => (
    <DropdownMenuItem
      key={label}
      aria-label={label}
      title={label}
      closeOnClick={false}
      disabled={!next}
      onClick={() => next && onChange(next)}
      className="flex-1 justify-center px-0"
    >
      <Icon className="size-5" />
    </DropdownMenuItem>
  )
  return (
    <>
      <DropdownMenuSeparator />
      <div role="presentation" className="flex">
        {MOVES.map(({ way, label, Icon }) => item(label, Icon, step(places, id, way, grid)))}
      </div>
      {hasSizes && (
        <div role="presentation" className="flex">
          {STRETCHES.map(({ how, label, Icon }) => item(label, Icon, stretch(places, id, how, mins, grid)))}
        </div>
      )}
      <DropdownMenuSeparator />
    </>
  )
}
