import { Spinner } from '@/components/Message'
import { Button } from '@/components/ui/button'

interface SaveBarProps {
  status: string
  label?: string
  isSaving: boolean
  /** Something entered can't be saved yet. */
  disabled?: boolean
  onUndo?: () => void
  /** Submits this form. Without one, the button calls `onSave`. */
  form?: string
  onSave?: () => void
}

/** Floats at the bottom of the page while there is something to save. */
export function SaveBar({ status, label = 'Save', isSaving, disabled, onUndo, form, onSave }: SaveBarProps) {
  return (
    <div className="sticky bottom-4 z-10 mt-6 flex items-center gap-2 rounded-card bg-popover p-3 pl-5 shadow-lg ring-1 ring-foreground/10">
      <p className="mr-auto min-w-0 truncate text-muted-foreground">{status}</p>
      {onUndo && (
        <Button variant="ghost" onClick={onUndo}>
          Undo
        </Button>
      )}
      <Button
        type={form ? 'submit' : 'button'}
        form={form}
        disabled={isSaving || disabled}
        onClick={form ? undefined : onSave}
      >
        {isSaving && <Spinner className="text-current" />}
        {label}
      </Button>
    </div>
  )
}
