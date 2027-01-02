import { use } from 'react'
import {
  deepEquals,
  enumOptionsValueForIndex,
  getUiOptions,
  type RegistryWidgetsType,
  type WidgetProps
} from '@rjsf/utils'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { FieldContext } from './empty'

const NOTHING = ''

/**
 * A menu's choices, by the names the plugin gives them in `enumNames`. RJSF reads names from the uiSchema only, and
 * plugins rely on the schema's, which the standard admin UI shows. A name goes with its value, since the uiSchema can
 * put the choices in another order, and names in the uiSchema win.
 */
function choicesOf({ schema, uiSchema, options }: Pick<WidgetProps, 'schema' | 'uiSchema' | 'options'>) {
  const choices = options.enumOptions ?? []
  const items = schema.items
  const holder = items && typeof items === 'object' && !Array.isArray(items) ? items : schema
  const { enum: values, enumNames: names } = holder as { enum?: unknown; enumNames?: unknown }
  if (!Array.isArray(values) || !Array.isArray(names) || getUiOptions(uiSchema).enumNames) return choices
  return choices.map((choice) => {
    const name: unknown = names[values.findIndex((value) => deepEquals(value, choice.value))]
    return name ? { ...choice, label: String(name) } : choice
  })
}

const CheckboxWidget = ({ id, value, disabled, readonly, onChange }: WidgetProps) => (
  <Switch id={id} checked={!!value} disabled={disabled || readonly} onCheckedChange={(checked) => onChange(checked)} />
)

/** Choices are tracked by position because their values can be any type. */
function SelectWidget(props: WidgetProps) {
  const { id, value, options, required, disabled, readonly, schema, rawErrors, label, multiple, onChange } = props
  const { isEmpty, leave } = use(FieldContext)
  const isWrong = isEmpty || !!rawErrors?.length
  if (multiple) return <CheckboxesWidget {...props} />
  const choices = choicesOf(props)
  const items: Record<string, string> = Object.fromEntries(choices.map((c, i) => [String(i), c.label]))
  const canBeEmpty = !required && schema.default === undefined
  const selected = choices.findIndex((c) => c.value === value)
  return (
    <Select
      items={{ [NOTHING]: 'Not set', ...items }}
      value={selected < 0 ? NOTHING : String(selected)}
      disabled={disabled || readonly}
      onOpenChange={(isOpen) => {
        if (!isOpen) leave()
      }}
      onValueChange={(index) =>
        onChange(index === NOTHING || index === null ? options.emptyValue : enumOptionsValueForIndex(index, choices))
      }
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={isWrong}
        aria-describedby={isWrong ? `${id}-error` : undefined}
        aria-required={required}
        className="w-full"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {canBeEmpty && <SelectItem value={NOTHING}>Not set</SelectItem>}
        {choices.map((choice, i) => (
          <SelectItem key={i} value={String(i)}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CheckboxesWidget({ id, value, schema, uiSchema, options, disabled, readonly, onChange }: WidgetProps) {
  const chosen = Array.isArray(value) ? (value as unknown[]) : []
  const choices = choicesOf({ schema, uiSchema, options })
  return (
    <div id={id} role="group">
      {choices.map((choice, i) => (
        <label key={i} className="flex min-h-11 items-center gap-3">
          <Checkbox
            checked={chosen.includes(choice.value)}
            disabled={disabled || readonly}
            // Kept in the order the choices are listed, whatever order they're ticked in.
            onCheckedChange={(checked) =>
              onChange(
                choices
                  .map((c) => c.value as unknown)
                  .filter((v) => (v === choice.value ? checked : chosen.includes(v)))
              )
            }
          />
          {choice.label}
        </label>
      ))}
    </div>
  )
}

const TextareaWidget = ({
  id,
  value,
  options,
  label,
  required,
  disabled,
  readonly,
  placeholder,
  rawErrors,
  onChange,
  onBlur
}: WidgetProps) => {
  const isWrong = use(FieldContext).isEmpty || !!rawErrors?.length
  return (
    <Textarea
      id={id}
      aria-label={label}
      aria-invalid={isWrong}
      aria-describedby={isWrong ? `${id}-error` : undefined}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      placeholder={placeholder}
      rows={Number(options.rows ?? 4)}
      value={(value as string | undefined) ?? ''}
      onChange={(event) => onChange(event.target.value === '' ? options.emptyValue : event.target.value)}
      onBlur={(event) => onBlur(id, event.target.value)}
    />
  )
}

export const widgets: RegistryWidgetsType = {
  CheckboxWidget,
  SelectWidget,
  RadioWidget: SelectWidget,
  CheckboxesWidget,
  TextareaWidget
}
