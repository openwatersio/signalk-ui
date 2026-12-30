import { useId, type ReactNode } from 'react'
import { Row } from '@/components/Card'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'

export interface SelectOption {
  value: string
  label: string
  /** What the row shows once this is chosen, when the label is too long for a phone. */
  short?: string
  /** A line under the label in the list, such as what the choice means. */
  line?: ReactNode
}

interface SelectRowProps {
  title: string
  /** A line under the title, such as what the setting does. */
  line?: ReactNode
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
  /** Something to do rather than a value, such as opening the page that manages the options. It ends the list. */
  action?: { label: string; onSelect: () => void }
}

/** Stands for the action in the list. Not a value any option has, which starts with a letter or digit. */
const ACTION = ':action'

/** A row in a card with one choice from a list, shown at the end of the row. */
export function SelectRow({ title, line, value, options, onChange, disabled, action }: SelectRowProps) {
  const id = useId()
  return (
    <Row
      title={title}
      line={line}
      htmlFor={id}
      end={
        <Select
          items={Object.fromEntries(options.map((option) => [option.value, option.short ?? option.label]))}
          value={value}
          disabled={disabled}
          onValueChange={(next) => {
            if (next === ACTION) action?.onSelect()
            else if (next && next !== value) onChange(next)
          }}
        >
          <SelectTrigger id={id} aria-label={title} className="min-w-40 text-base text-foreground">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end" className="w-auto max-w-(--available-width) min-w-64">
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                <span className="flex min-w-0 flex-col whitespace-normal">
                  <span>{option.label}</span>
                  {option.line && <span className="text-sm text-muted-foreground">{option.line}</span>}
                </span>
              </SelectItem>
            ))}
            {action && (
              <>
                <SelectSeparator />
                <SelectItem value={ACTION}>{action.label}</SelectItem>
              </>
            )}
          </SelectContent>
        </Select>
      }
    />
  )
}
