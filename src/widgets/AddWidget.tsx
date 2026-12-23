import { X } from 'lucide-react'
import { Sheet, SheetClose } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { TYPES } from './catalog'
import { sampleOf } from './slots'
import type { WidgetType } from './types'
import { Preview } from './Widget'

interface AddWidgetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (type: WidgetType) => void
}

/** The kinds of widget there are, to pick one to set up. */
export function AddWidget({ open, onOpenChange, onChoose }: AddWidgetProps) {
  return (
    <Sheet label="Add a widget" open={open} onOpenChange={onOpenChange}>
      <div className="flex flex-none items-center justify-between gap-2 p-3 pl-5">
        <h2 className="text-base font-semibold">Add a widget</h2>
        <SheetClose render={<Button variant="ghost" size="icon" aria-label="Close" />}>
          <X />
        </SheetClose>
      </div>
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {TYPES.map((type) => (
          <li key={type.id}>
            <button
              type="button"
              onClick={() => onChoose(type)}
              className="flex w-full items-center gap-4 px-5 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              {/* Each at its smallest size, so every row's picture is the same shape whatever sizes the type has. */}
              <Preview {...sampleOf(type)} size={type.sizes.includes('1x1') ? '1x1' : type.defaultSize} scale={0.8} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium">{type.name}</span>
                <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{type.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
