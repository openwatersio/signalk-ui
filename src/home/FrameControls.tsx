import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import type { useDraggable } from '@dnd-kit/core'
import { CircleMinus, CornerUpRight, Minus, Settings2 } from 'lucide-react'
import { cn } from 'cn'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { AppSizes } from './AppSizes'
import { isFocusTaken } from './menuFocus'
import { AT_CORNER } from './spacing'

/** What the controls of a frame that has a place get from the frame they are over. */
export interface FrameSpot {
  listeners?: ReturnType<typeof useDraggable>['listeners']
  isDragging: boolean
  moves: ReactNode
  handles: ReactNode
}
export const FrameSpotContext = createContext<FrameSpot | undefined>(undefined)

interface FrameControlsProps {
  name: string
  /** The frame goes to the edges of the screen, so nothing can hang over its corner. */
  isToEdge: boolean
  onRemove: () => void
  onSettings: () => void
  /** Missing when the app's icon is already on this page. */
  onIcon?: () => void
  /** The other pages it could go to. */
  others: { index: number; name: string }[]
  onCarry: (to: number) => void
}

/** What lies over an app frame while Home is edited: a touch offers what can be done with it, as on any tile. */
export function FrameControls({ name, isToEdge, onRemove, onSettings, onIcon, others, onCarry }: FrameControlsProps) {
  const [isOpen, setIsOpen] = useState(false)
  const spot = useContext(FrameSpotContext)
  const cover = useRef<HTMLButtonElement>(null)
  // The frame is too large for a menu to open beside, so it opens at the corner.
  const corner = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  return (
    <>
      <button
        ref={cover}
        type="button"
        aria-label={`Arrange ${name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        {...spot?.listeners}
        className={cn(
          'absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset in-data-[spacing=none]:rounded-none',
          spot && 'cursor-grab touch-none',
          spot?.isDragging && 'cursor-grabbing'
        )}
      />
      {!spot?.isDragging && spot?.handles}
      <button
        ref={corner}
        type="button"
        aria-label={`Remove ${name}`}
        onClick={onRemove}
        className={cn(
          'absolute z-20 flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/55 in-data-photo:backdrop-blur-md',
          isToEdge ? 'top-2 left-2' : AT_CORNER
        )}
      >
        <Minus className="size-4" strokeWidth={3} />
      </button>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          align="start"
          anchor={corner}
          ref={menu}
          finalFocus={() => !isFocusTaken(menu.current) && cover.current}
          aria-label={`Arrange ${name}`}
        >
          <DropdownMenuItem onClick={onSettings}>
            <Settings2 /> Settings
          </DropdownMenuItem>
          <AppSizes isPane onIcon={onIcon} />
          {spot?.moves}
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
    </>
  )
}
