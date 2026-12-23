import { useId, useState, type ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'

interface PromptProps {
  open: boolean
  title: string
  children?: ReactNode
  /** What the field asks for, such as "Name". */
  label: string
  initial: string
  /** Says what will happen, such as "Save". */
  action: string
  /** Why the value can't be used, if it can't. An empty value can't be used either, without a message. */
  problemWith?: (value: string) => string | undefined
  isBusy?: boolean
  onSubmit: (value: string) => void
  onClose: () => void
}

/** Asks for one piece of text before doing something, such as a name before saving. */
export function Prompt(props: PromptProps) {
  return (
    <AlertDialog open={props.open} onOpenChange={(next) => !next && props.onClose()}>
      {/* Mounted only while open, so each time starts from the initial value. */}
      {props.open && <Form {...props} />}
    </AlertDialog>
  )
}

function Form({ title, children, label, initial, action, problemWith, isBusy, onSubmit }: PromptProps) {
  const [value, setValue] = useState(initial)
  const id = useId()
  const problem = problemWith?.(value)
  const isEmpty = !value.trim()
  return (
    <AlertDialogContent>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault()
          if (!isEmpty && !problem && !isBusy) onSubmit(value)
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {children && <AlertDialogDescription render={<div />}>{children}</AlertDialogDescription>}
        </AlertDialogHeader>
        <div className="flex flex-col gap-2">
          <label htmlFor={id} className="text-sm font-medium">
            {label}
          </label>
          <Input
            id={id}
            value={value}
            autoFocus
            aria-invalid={!!problem}
            onChange={(event) => setValue(event.target.value)}
          />
          {problem && <p className="text-sm text-destructive">{problem}</p>}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction type="submit" disabled={isEmpty || !!problem || isBusy}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </form>
    </AlertDialogContent>
  )
}
