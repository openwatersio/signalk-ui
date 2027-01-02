import type { ComponentProps, ReactNode } from 'react'
import { Dialog } from '@base-ui/react/dialog'

interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What a screen reader calls it. */
  label: string
  /** What has the focus once it closes, instead of what opened it. */
  finalFocus?: ComponentProps<typeof Dialog.Popup>['finalFocus']
  children: ReactNode
}

/** Something to choose from or fill in, over the page: up from the bottom on a phone, a panel anywhere wider. */
export function Sheet({ open, onOpenChange, label, finalFocus, children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Popup
          data-sheet-open
          aria-label={label}
          finalFocus={finalFocus}
          className="fixed inset-x-0 top-[max(calc(env(safe-area-inset-top)+2.5rem),var(--alert-bottom,0px))] bottom-(--sheet-bottom,0px) z-50 flex flex-col rounded-t-card bg-popover text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:top-[max(10vh,var(--alert-bottom,0px))] sm:bottom-auto sm:mx-auto sm:max-h-[min(75vh,calc(100dvh-max(10vh,var(--alert-bottom,0px))-max(1rem,var(--sheet-bottom,0px))))] sm:w-full sm:max-w-lg sm:rounded-card data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export const SheetClose = Dialog.Close
