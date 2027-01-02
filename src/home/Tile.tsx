import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { useDraggable } from '@dnd-kit/core'
import { cn } from 'cn'
import { Check, CircleMinus, CornerUpRight, Minus, Settings2 } from 'lucide-react'
import { Link } from 'react-router'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { dataPath } from '@/pages/DataPage'
import { PluginIcon } from '@/plugins/PluginIcon'
import { typeOf } from '@/widgets/catalog'
import { sizeOf, type Context } from '@/widgets/slots'
import { describe, SizeIcon, Widget } from '@/widgets/Widget'
import { SIZE_NAMES } from '@/widgets/WidgetSettings'
import { AppSizes } from './AppSizes'
import type { Shown } from './layout'
import { isFocusTaken } from './menuFocus'
import { ALL_SIDES } from './lines'
import { AROUND_EACH, AT_CORNER, LINES } from './spacing'
import { appPath, type App, type AppItem, type FrameItem, type Size, type WidgetItem } from './model'

const ICON =
  'flex h-full w-full flex-col items-center gap-2 rounded-xl px-1 pt-3 pb-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

const iconSize = (isScaled: boolean) => (isScaled ? 'clamp(28px, min(52cqh, 64cqw), 128px)' : 64)
const SCALED = '[container-type:size] justify-center py-1'
/**
 * Only the first line of a name counts in centering a scaled icon, so icons beside each other line up whatever their
 * names. In a tile too short for a second line to hang under that, every name counts as two.
 */
const FIRST_LINE = 'h-[2lh] [@container(min-height:6.5rem)]:h-[1lh] w-full flex-none text-[13px] leading-tight'
const NAME = 'line-clamp-2 w-full px-1 text-center text-[13px] leading-tight font-medium break-words'

/** Puts something on the corner of an icon, laid out as the icon and its name are, without being in their link. */
function OnIcon({ app, isScaled, children }: { app: App; isScaled: boolean; children: ReactNode }) {
  const size = iconSize(isScaled)
  return (
    <div className={cn('pointer-events-none absolute inset-0 z-20', ICON, isScaled && SCALED)}>
      <span className="relative flex-none" style={{ width: size, height: size }}>
        {children}
      </span>
      {/* Not text of its own, which would be there twice. */}
      <span className={isScaled ? FIRST_LINE : 'contents'}>
        <span data-name={app.name} className={cn(NAME, 'invisible before:content-[attr(data-name)]')} />
      </span>
    </div>
  )
}

function Icon({ app, isScaled }: { app: App; isScaled: boolean }) {
  return (
    <>
      <span className="rounded-[14px] shadow-sm transition group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
        <PluginIcon plugin={app} size={iconSize(isScaled)} />
      </span>
      <span className={isScaled ? FIRST_LINE : 'contents'}>
        <span className={NAME}>{app.name}</span>
      </span>
    </>
  )
}

/**
 * Each tile's own speed and starting point, so the grid doesn't sway as one. The same every time for the same tile.
 * `amount` turns it down for a large tile, whose corners would otherwise travel much further than an icon's.
 */
function wiggle(id: string, amount = 1): CSSProperties {
  let seed = 0
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0
  const turn = 110 + (seed % 40)
  const shift = 150 + ((seed >>> 8) % 50)
  return {
    ['--wiggle' as string]: amount,
    animationDuration: `${turn}ms, ${shift}ms`,
    animationDelay: `-${(seed >>> 4) % turn}ms, -${(seed >>> 12) % shift}ms`,
    animationDirection: seed % 2 ? 'alternate' : 'alternate-reverse'
  }
}

export interface TileProps {
  shown: Shown
  context: Context
  isEditing: boolean
  /** What picks it up, from the drag library. */
  drag: Pick<ReturnType<typeof useDraggable>, 'setNodeRef' | 'listeners' | 'isDragging'>
  /** On the list item, which puts it in its place. */
  style?: CSSProperties
  className?: string
  /** The size its place gives it, where it has one. */
  size?: Size
  /** What its menu has to move it. */
  moves: ReactNode
  /** What it is resized by, over its edges. */
  handles?: ReactNode
  onRemove: () => void
  onSettings?: (item: WidgetItem) => void
  onAppSettings: (item: AppItem | FrameItem) => void
  /** Missing where it is resized by its edges. */
  onResize?: (item: WidgetItem, size: Size) => void
  /** Shows an app on the page, running. Missing when the page has no room for another. */
  onPane?: () => void
  /** Shows an app that runs on larger screens as its icon on all of them. */
  onIcon?: () => void
  /** The other pages, for carrying this to one of them. */
  others: { index: number; name: string }[]
  onCarry: (to: number) => void
  /** The sides it has to draw a line on, where nothing beside it does. */
  open?: string
}

/** An app's icon or a widget, which opens what it shows. While editing, touching it offers what can be done with it. */
export function Tile({
  shown,
  context,
  isEditing,
  drag: { setNodeRef, listeners, isDragging },
  style,
  className,
  size: given,
  moves,
  handles,
  onRemove,
  onSettings,
  onAppSettings,
  onResize,
  onPane,
  onIcon,
  others,
  onCarry,
  open
}: TileProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A menu left open when editing ends would open by itself the next time.
  if (!isEditing && isOpen) setIsOpen(false)
  const link = useRef<HTMLAnchorElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const isTouch = useRef(false)
  const { item, app } = shown
  const widget = item.type === 'widget' ? item : undefined
  /** The widget at the size it has here, which can be another than a phone gives it. */
  const drawn = widget && given ? { ...widget, size: given } : widget
  const type = widget && typeOf(widget.widget)
  const size = given ?? (widget ? sizeOf(widget, type) : '1x1')
  const said = widget && describe(widget, context)
  const name = app?.name ?? said?.name ?? ''
  // A widget opens the value it shows. One with nothing chosen opens its settings.
  const choice = said?.opens
  const path = choice?.path
  const removal = (at: string) => (
    <button
      type="button"
      aria-label={`Remove ${name}`}
      onClick={onRemove}
      className={cn(
        'absolute flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/55 in-data-photo:backdrop-blur-md',
        at
      )}
    >
      <Minus className="size-4" strokeWidth={3} />
    </button>
  )
  return (
    <li ref={setNodeRef} style={style} className={cn('flex min-w-0', className)}>
      <div
        style={isEditing ? wiggle(item.id, widget ? 0.4 : 1) : undefined}
        // Picked up, it is beside nothing.
        data-sides={isDragging ? ALL_SIDES : open}
        className={cn(
          'relative flex w-full motion-reduce:animate-none',
          widget && LINES,
          isEditing && !isDragging && !isOpen && 'animate-wiggle'
        )}
      >
        {/*
          The same link in both modes, because a finger's drag ends when the element under it is replaced. While
          editing it acts as a button for the menu, which isn't its own trigger: that opens on the press that starts a
          drag.
        */}
        <Link
          ref={link}
          to={app ? appPath(app.id) : path ? dataPath(path, '', choice.source) : '/'}
          // The browser's own drag of a link or its picture would take the press.
          draggable={false}
          {...(isEditing
            ? { role: 'button', 'aria-label': `Arrange ${name}`, 'aria-haspopup': 'menu', 'aria-expanded': isOpen }
            : said && { 'aria-label': `${said.name}: ${said.text}` })}
          {...listeners}
          onPointerDown={(event) => (isTouch.current = event.pointerType === 'touch')}
          onClick={(event) => {
            if (isEditing) {
              event.preventDefault()
              setIsOpen(true)
            } else if (drawn && !path) {
              event.preventDefault()
              onSettings?.(drawn)
            }
          }}
          onKeyDown={(event) => {
            if (!isEditing || event.key !== ' ') return
            event.preventDefault()
            setIsOpen(true)
          }}
          // A held finger also asks the browser for its own menu for the link.
          onContextMenu={(event) => isTouch.current && event.preventDefault()}
          className={cn(
            'transition-transform select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] motion-reduce:transition-none',
            widget
              ? cn(
                  'block h-full w-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  AROUND_EACH,
                  'in-data-[spacing=none]:rounded-none in-data-[spacing=none]:focus-visible:ring-inset',
                  // It goes over others, and has no surface of its own to hide them.
                  isDragging && 'in-data-[spacing=none]:bg-(--solid)'
                )
              : ICON,
            app && given && SCALED,
            // While editing, a finger moving on a tile is a drag, not a scroll.
            // The icon answers a pointer only where a touch opens the app.
            isEditing ? 'cursor-grab touch-none' : 'group touch-manipulation',
            isDragging && (widget ? 'scale-105 cursor-grabbing' : 'scale-110 cursor-grabbing')
          )}
        >
          {app ? <Icon app={app} isScaled={!!given} /> : drawn && <Widget item={drawn} context={context} />}
        </Link>
        {isEditing &&
          !isDragging &&
          (app ? (
            <OnIcon app={app} isScaled={!!given}>
              {removal('pointer-events-auto -top-2.5 -left-2.5')}
            </OnIcon>
          ) : (
            removal(cn('z-20', AT_CORNER))
          ))}
        {!isDragging && handles}
      </div>
      <DropdownMenu open={isEditing && isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          align="center"
          anchor={link}
          ref={menu}
          finalFocus={() => !isFocusTaken(menu.current) && link.current}
          aria-label={`Arrange ${name}`}
        >
          {widget && (
            <DropdownMenuItem disabled={!onSettings} onClick={() => drawn && onSettings?.(drawn)}>
              <Settings2 /> Settings
            </DropdownMenuItem>
          )}
          {widget &&
            type &&
            onResize &&
            type.sizes.length > 1 &&
            type.sizes.map((each) => (
              <DropdownMenuItem key={each} onClick={() => onResize(widget, each)}>
                <SizeIcon size={each} /> {SIZE_NAMES[each]}
                {each === size && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          {item.type !== 'widget' && (
            <>
              <DropdownMenuItem onClick={() => onAppSettings(item)}>
                <Settings2 /> Settings
              </DropdownMenuItem>
              <AppSizes isPane={item.type === 'frame'} onPane={onPane} onIcon={onIcon} />
            </>
          )}
          {moves}
          {others.map((other) => (
            <DropdownMenuItem key={other.index} onClick={() => onCarry(other.index)}>
              <CornerUpRight /> Move to {other.name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={onRemove}>
            <CircleMinus /> Remove from this dashboard
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
