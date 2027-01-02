import { useState, type ComponentProps } from 'react'
import { closestCenter, DndContext } from '@dnd-kit/core'
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { typeOf } from '@/widgets/catalog'
import { sizeOf, type Context } from '@/widgets/slots'
import { drawnAt, type Places } from './places'
import { sizesOf } from './arrange'
import { ResizeHandles, Steps, useSheet, useSpot } from './Board'
import { useHold } from './drag'
import { SPANS } from './grid'
import { canShow, isOn, move, moveTo, pageName, putApp, remove, replace, type Shown } from './layout'
import { openSides, useLaidOut } from './lines'
import type { AppItem, FrameItem, LayoutPage, WidgetItem } from './model'
import { Tile, type TileProps } from './Tile'

/** What the icons and widgets of a dashboard need, however it is laid out. */
interface TilesProps {
  pages: LayoutPage[]
  /** The page being shown. */
  on: number
  context: Context
  /** Opens a widget's settings. Missing while Home can't be changed. */
  onSettings?: (item: WidgetItem) => void
  onAppSettings: (item: AppItem | FrameItem) => void
  isEditing: boolean
  onChange: (pages: LayoutPage[]) => void
}

/** Turns an app frame into its app's icon. Nothing when the page has that icon already. */
export const toIcon = (pages: LayoutPage[], on: number, frame: FrameItem, onChange: (pages: LayoutPage[]) => void) => {
  const choice = { app: frame.app, isPane: false }
  return canShow(pages, on, choice, frame) ? () => onChange(putApp(pages, on, choice, frame)) : undefined
}

function tileProps(one: Shown, { pages, on, context, isEditing, onChange, onSettings, onAppSettings }: TilesProps) {
  const { item } = one
  return {
    shown: one,
    context,
    isEditing,
    onRemove: () => onChange(remove(pages, item.id, on)),
    onSettings,
    onAppSettings,
    onPane:
      item.type === 'app' && canShow(pages, on, { isPane: true })
        ? () => onChange(putApp(pages, on, { app: item.id, isPane: true }, item))
        : undefined,
    onIcon: item.type === 'frame' ? toIcon(pages, on, item, onChange) : undefined,
    // The other pages it could be carried to. A page has one icon of each app, and a few apps running.
    others: pages.flatMap((page, index) =>
      index !== on && (item.type === 'frame' ? canShow(pages, index, { isPane: true }) : !isOn(pages, item.id, index))
        ? [{ index, name: pageName(page, index) }]
        : []
    ),
    onCarry: (to: number) => onChange(moveTo(pages, item.id, to, on))
  }
}

interface GridProps extends TilesProps {
  shown: Shown[]
  /** How the tiles are laid out. */
  className: string
  /** Starts editing, when a held app is picked up. Missing while Home can't be changed. */
  onEdit?: () => void
}

/**
 * The apps and widgets of a dashboard in the order of their list, as a phone shows them. Touching one opens it, and holding one picks it up and starts editing, in the same
 * press. While editing, one drags at once, and touching it offers the same moves without dragging.
 */
export function Grid({
  shown,
  pages,
  on,
  context,
  className,
  isEditing,
  onEdit,
  onChange,
  onSettings,
  onAppSettings
}: GridProps) {
  const { sensors, pickUp, letGo } = useHold(isEditing, onEdit)
  const { list, boxes, style } = useLaidOut(shown, className)
  const [isMoving, setIsMoving] = useState(false)
  const stop = () => {
    letGo()
    setIsMoving(false)
  }
  const items = pages[on]?.items ?? []
  const at = (id: unknown) => items.findIndex((item) => item.id === id)
  const swap = (one: Shown, neighbor?: Shown) =>
    neighbor && onChange(move(pages, at(one.item.id), at(neighbor.item.id), on))
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => {
        pickUp()
        setIsMoving(true)
      }}
      onDragCancel={stop}
      onDragEnd={({ active, over }) => {
        stop()
        if (over && active.id !== over.id) onChange(move(pages, at(active.id), at(over.id), on))
      }}
    >
      <SortableContext items={shown.map(({ item }) => item.id)} strategy={rectSortingStrategy}>
        {/* Meanwhile each has glass of its own, since those that make way aren't where they were laid out. */}
        <ul ref={list} data-sheet={isMoving ? undefined : ''} style={style} className={cn('relative', className)}>
          {shown.map((one, index) => (
            <SortableTile
              key={one.item.id}
              {...tileProps(one, { pages, on, context, isEditing, onChange, onSettings, onAppSettings })}
              isFixed={!isEditing && !onEdit}
              open={boxes.has(one.item.id) ? openSides(boxes.get(one.item.id)!, boxes.values()) : undefined}
              onResize={(item, size) => onChange(replace(pages, { ...item, size }))}
              moves={
                <>
                  <DropdownMenuItem disabled={index === 0} onClick={() => swap(one, shown[index - 1])}>
                    <ArrowLeft /> Move earlier
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={index === shown.length - 1} onClick={() => swap(one, shown[index + 1])}>
                    <ArrowRight /> Move later
                  </DropdownMenuItem>
                </>
              }
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

function SortableTile({
  isFixed,
  ...props
}: Omit<TileProps, 'drag'> & {
  /** Can't be picked up. */
  isFixed: boolean
}) {
  const { item } = props.shown
  const drag = useSortable({ id: item.id, disabled: isFixed })
  const size = item.type === 'widget' ? sizeOf(item, typeOf(item.widget)) : '1x1'
  return (
    <Tile
      {...props}
      drag={drag}
      style={{ transform: CSS.Translate.toString(drag.transform), transition: drag.transition }}
      className={cn(SPANS[size], drag.isDragging && 'relative z-10')}
    />
  )
}

/** The apps and widgets of a dashboard, each in its place on the board they are in. */
export function PlacedTiles({ shown, places, ...props }: TilesProps & { shown: Shown[]; places: Places }) {
  // Read and tabbed through as they are placed.
  const at = ({ item }: Shown) => places.get(item.id) ?? [0, 0]
  const sheet = useSheet(shown.flatMap(({ item }) => (item.type === 'widget' ? [item.id] : [])))
  const inOrder = [...shown].sort((a, b) => at(a)[1] - at(b)[1] || at(a)[0] - at(b)[0])
  return (
    // No box of its own, so the tiles are placed on the board.
    <ul {...sheet}>
      {inOrder.map((one) => (
        <PlacedTile key={one.item.id} {...tileProps(one, props)} />
      ))}
    </ul>
  )
}

function PlacedTile(props: Omit<ComponentProps<typeof Tile>, 'drag' | 'moves' | 'open'>) {
  const { item } = props.shown
  const { place, style, className, open, ...drag } = useSpot(item.id)
  return (
    <Tile
      {...props}
      drag={drag}
      open={open}
      style={style}
      className={className}
      size={place && (item.type === 'widget' ? drawnAt(place, sizesOf(item)) : '1x1')}
      moves={<Steps id={item.id} hasSizes={item.type === 'widget'} />}
      handles={item.type === 'widget' && <ResizeHandles id={item.id} />}
    />
  )
}
