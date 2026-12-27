import type { ComponentProps, ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { cn } from 'cn'

interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What a screen reader calls it. */
  label: string
  /** The part of the screen it stays in, such as what is beside the menu. Without one it is over everything. */
  room?: HTMLElement | null
  /** What has the focus once it closes, instead of what opened it. */
  finalFocus?: ComponentProps<typeof Dialog.Popup>['finalFocus']
  children: ReactNode
}

/** Something to choose from or fill in, over the page: up from the bottom on a phone, a panel anywhere wider. */
export function Sheet({ open, onOpenChange, label, room, finalFocus, children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={room} className={room ? 'absolute inset-0 z-40' : undefined}>
        <Dialog.Backdrop
          className={cn(
            'inset-0 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
            room ? 'absolute bg-black/20' : 'fixed z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs'
          )}
        />
        <Dialog.Popup
          aria-label={label}
          finalFocus={finalFocus}
          className={cn(
            'inset-x-0 bottom-0 flex flex-col rounded-t-card bg-popover text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
            room
              ? 'absolute max-h-[calc(100%-2.5rem)] md:top-[max(1rem,8vh)] md:bottom-auto md:mx-auto md:max-h-[min(calc(100%-2rem),80vh)] md:w-[calc(100%-2rem)] md:max-w-lg md:rounded-card'
              : 'fixed top-[calc(env(safe-area-inset-top)+2.5rem)] z-50 sm:top-[10vh] sm:bottom-auto sm:mx-auto sm:max-h-[75vh] sm:w-full sm:max-w-lg sm:rounded-card'
          )}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export const SheetClose = Dialog.Close
