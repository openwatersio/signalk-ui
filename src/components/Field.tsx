import { useId, type ReactNode } from 'react'
import { cn } from 'cn'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface FieldProps {
  label: string
  hint?: ReactNode
  /** Several controls under one label, each with a name of its own. */
  isGroup?: boolean
  /** The control goes underneath and takes the full width, for long text. */
  isWide?: boolean
  /** The control, which takes the ID it is given so the label names it. */
  children: (id: string) => ReactNode
}

/** A setting in a card: its label on the left and its control on the right, or underneath where there isn't room. */
export function Field({ label, hint, isGroup, isWide, children }: FieldProps) {
  const id = useId()
  return (
    <div className="@container" {...(isGroup && { role: 'group', 'aria-labelledby': id })}>
      <div
        className={cn(
          'flex min-h-14 flex-col justify-center gap-x-6 gap-y-2 px-4 py-2.5',
          !isWide && '@xl:flex-row @xl:items-center'
        )}
      >
        <div className={cn('min-w-0', !isWide && 'flex-1')}>
          {isGroup ? (
            <p id={id} className="leading-snug font-medium">
              {label}
            </p>
          ) : (
            <label htmlFor={id} className="block leading-snug font-medium">
              {label}
            </label>
          )}
          {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn('w-full min-w-0', !isWide && '@xl:w-72 @xl:flex-none')}>{children(id)}</div>
      </div>
    </div>
  )
}

interface ChoiceProps {
  id?: string
  /** Names it when there is no label beside it. */
  label?: string
  value: string
  options: [value: string, title: string][]
  onChange: (value: string) => void
}

/** A menu to choose one of a few values from. */
export function Choice({ id, label, value, options, onChange }: ChoiceProps) {
  return (
    <Select items={Object.fromEntries(options)} value={value} onValueChange={(next) => onChange(next ?? '')}>
      <SelectTrigger id={id} aria-label={label} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, title]) => (
          <SelectItem key={option} value={option}>
            {title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
