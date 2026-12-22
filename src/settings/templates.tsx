import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  getInputProps,
  getUiOptions,
  type ArrayFieldItemTemplateProps,
  type ArrayFieldTemplateProps,
  type BaseInputTemplateProps,
  type DescriptionFieldProps,
  type FieldErrorProps,
  type FieldHelpProps,
  type FieldTemplateProps,
  type ObjectFieldTemplateProps,
  type RJSFSchema,
  type TemplatesType,
  type WrapIfAdditionalTemplateProps
} from '@rjsf/utils'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import Markdown from 'react-markdown'
import { useLocation } from 'react-router'
import { cn } from 'cn'
import { Card } from '@/components/Card'
import { Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Disclosure } from './Disclosure'
import { FindContext, SoughtContext } from './find'
import { hasErrors, isGroup, itemName, mentions, summaryOf, titleOf } from './schema'

/*
 * How a plugin's schema becomes a form.
 *
 * Single settings are rows in a card. A group gets its heading and its card from whatever contains it, so a group only
 * ever renders rows. At the top level a group is a section, or a row that opens when there are many. Deeper down it
 * is always a row that opens.
 */

/** More groups than this at the top level are closed to begin with. */
const MANY_GROUPS = 6

const Description = ({ children }: { children?: ReactNode }) =>
  typeof children === 'string' ? (
    <div className="readme">
      <Markdown>{children}</Markdown>
    </div>
  ) : (
    children
  )

function ObjectFieldTemplate(props: ObjectFieldTemplateProps) {
  const { properties, fieldPathId, schema, uiSchema, registry, formData, errorSchema } = props
  const find = use(FindContext).trim()
  const sought = use(SoughtContext)
  const isTop = fieldPathId.path.length === 0
  const value = (formData ?? {}) as Record<string, unknown>

  const all = properties.map((property) => {
    const child = (schema.properties?.[property.name] ?? {}) as RJSFSchema
    const childSchema = registry.schemaUtils.retrieveSchema(child, value[property.name])
    return { ...property, schema: childSchema, uiSchema: uiSchema?.[property.name] }
  })
  const shown = all.filter((p) => !p.hidden && (!isTop || !find || mentions(p.name, p.schema, find)))
  const singles = shown.filter((p) => !isGroup(p.schema))
  const groups = shown.filter((p) => isGroup(p.schema))
  const hidden = all
    .filter((p) => p.hidden)
    .map((p) => (
      <div key={p.name} hidden>
        {p.content}
      </div>
    ))
  const description = (p: (typeof all)[number]) => {
    const text = getUiOptions(p.uiSchema).description ?? p.schema.description
    return text ? <Description>{text}</Description> : undefined
  }

  const rows = (
    <>
      {singles.map((p) => (
        <div key={p.name} className="border-b last:border-b-0">
          {p.content}
        </div>
      ))}
      {props.schema.additionalProperties ? (
        <AddButton onClick={props.onAddProperty} disabled={props.disabled || props.readonly} />
      ) : null}
    </>
  )
  const closedGroups = groups.map((p) => (
    <Disclosure
      key={p.name}
      title={titleOf(p.name, p.schema, p.uiSchema)}
      description={description(p)}
      summary={summaryOf(value[p.name])}
      forceOpen={
        hasErrors(errorSchema?.[p.name]) ||
        (isTop && !!find && shown.length <= 3) ||
        !!sought?.startsWith(`${fieldPathId.$id}_${p.name}_`)
      }
    >
      {p.content}
    </Disclosure>
  ))
  if (!isTop)
    return (
      <>
        {hidden}
        {rows}
        {closedGroups}
      </>
    )

  return (
    <div className="space-y-6">
      {hidden}
      {schema.description && !find && (
        <div className="px-1 text-muted-foreground">
          <Description>{schema.description}</Description>
        </div>
      )}
      {find && !shown.length && (
        <p className="px-1 py-8 text-center text-muted-foreground">No settings match “{find}”.</p>
      )}
      {(singles.length > 0 || !!schema.additionalProperties) && <Card>{rows}</Card>}
      {groups.length > MANY_GROUPS || find
        ? groups.length > 0 && <Card>{closedGroups}</Card>
        : groups.map((p) => (
            <Section key={p.name} title={titleOf(p.name, p.schema, p.uiSchema)} description={description(p)}>
              <Card>{p.content}</Card>
            </Section>
          ))}
    </div>
  )
}

/** Visits that have gone to their setting. Coming back to one returns to where the page was scrolled instead. */
const arrived = new Set<string>()

function FieldTemplate(props: FieldTemplateProps) {
  const {
    id,
    label,
    required,
    hidden,
    children,
    description,
    rawDescription,
    errors,
    help,
    displayLabel,
    schema,
    uiSchema,
    fieldPathId,
    registry
  } = props
  const isSought = use(SoughtContext) === id
  const row = useRef<HTMLDivElement>(null)
  // An address typed into the browser has no key of its own, so the setting tells those apart.
  const visit = `${useLocation().key} ${id}`
  // An effect, so it comes after the shell has scrolled a new page to its top. It focuses the row rather than its control,
  // so the row stands out until something else is touched and no on-screen keyboard opens.
  useEffect(() => {
    if (!isSought || arrived.has(visit)) return
    arrived.add(visit)
    row.current?.focus({ preventScroll: true })
    row.current?.scrollIntoView({ block: 'center' })
  }, [isSought, visit])
  if (hidden) return <div hidden>{children}</div>
  if (isGroup(schema))
    return (
      <>
        {children}
        {errors}
      </>
    )

  const isListItem = typeof fieldPathId.path.at(-1) === 'number'
  if (isListItem)
    return (
      <div className="min-w-0 flex-1">
        {children}
        {errors}
      </div>
    )

  const isSwitch = schema.type === 'boolean' && !getUiOptions(uiSchema).widget
  const isWide =
    ['textarea', 'checkboxes', 'radio'].includes(String(getUiOptions(uiSchema, registry.globalUiOptions).widget)) ||
    schema.type === 'array'
  const text = (
    <span className="min-w-0 flex-1">
      <label htmlFor={id} className="block leading-snug break-words">
        {label}
        {required && !isSwitch && <span className="text-muted-foreground"> (required)</span>}
      </label>
      {rawDescription && <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>}
      {help}
    </span>
  )
  return (
    <WrapIfAdditional {...props}>
      <div
        ref={row}
        tabIndex={isSought ? -1 : undefined}
        className={cn(
          'flex min-h-14 gap-x-6 gap-y-2 px-4 py-2.5',
          isSwitch ? 'items-center' : 'flex-col justify-center',
          !isSwitch && !isWide && '@xl:flex-row @xl:items-center',
          isSought && 'transition-colors outline-none focus:bg-primary/15'
        )}
      >
        {displayLabel || isSwitch ? text : null}
        <div
          className={cn('min-w-0', isSwitch ? 'flex-none' : 'w-full', !isSwitch && !isWide && '@xl:w-72 @xl:flex-none')}
        >
          {children}
          {errors}
        </div>
      </div>
    </WrapIfAdditional>
  )
}

/** A setting whose name you choose as well as its value. */
function WrapIfAdditional({
  children,
  schema,
  label,
  onKeyRenameBlur,
  onRemoveProperty,
  disabled,
  readonly
}: WrapIfAdditionalTemplateProps) {
  if (!('__additional_property' in schema)) return <>{children}</>
  return (
    <div className="flex items-center gap-2 pr-2">
      <Input
        aria-label="Name"
        className="ml-4 max-w-40"
        defaultValue={label}
        disabled={disabled || readonly}
        onBlur={onKeyRenameBlur}
      />
      <div className="min-w-0 flex-1">{children}</div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${label}`}
        disabled={disabled || readonly}
        onClick={onRemoveProperty}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

const ListContext = createContext<{ values: unknown[]; errors: unknown; justAdded: boolean }>({
  values: [],
  errors: undefined,
  justAdded: false
})

function ArrayFieldTemplate({
  items,
  canAdd,
  onAddClick,
  disabled,
  readonly,
  formData,
  errorSchema,
  fieldPathId
}: ArrayFieldTemplateProps) {
  const [justAdded, setJustAdded] = useState(false)
  const content = (
    <ListContext value={{ values: (formData as unknown[] | undefined) ?? [], errors: errorSchema, justAdded }}>
      {items}
      {canAdd && (
        <AddButton
          disabled={disabled || readonly}
          onClick={() => {
            setJustAdded(true)
            onAddClick()
          }}
        />
      )}
    </ListContext>
  )
  return fieldPathId.path.length === 0 ? <Card>{content}</Card> : content
}

function ArrayFieldItemTemplate({ children, index, schema, buttonsProps: b, hasToolbar }: ArrayFieldItemTemplateProps) {
  const { values, errors, justAdded } = use(ListContext)
  const isOff = b.disabled || b.readonly
  const buttons = hasToolbar && (
    <>
      {(b.hasMoveUp || b.hasMoveDown) && (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Move up"
            disabled={isOff || !b.hasMoveUp}
            onClick={b.onMoveUpItem}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Move down"
            disabled={isOff || !b.hasMoveDown}
            onClick={b.onMoveDownItem}
          >
            <ArrowDown />
          </Button>
        </>
      )}
      {b.hasRemove && (
        <Button variant="ghost" size="icon" aria-label="Remove" disabled={isOff} onClick={b.onRemoveItem}>
          <Trash2 />
        </Button>
      )}
    </>
  )
  if (!isGroup(schema))
    return (
      <div className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
        {children}
        {buttons}
      </div>
    )
  return (
    <Disclosure
      title={itemName(values[index], index)}
      summary={summaryOf(values[index])}
      defaultOpen={justAdded && index === values.length - 1}
      forceOpen={hasErrors((errors as Record<number, unknown> | undefined)?.[index])}
    >
      {children}
      <div className="flex justify-end border-t px-2 py-1">{buttons}</div>
    </Disclosure>
  )
}

const AddButton = (props: { onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    className="flex min-h-14 w-full items-center gap-2 px-4 font-medium text-primary outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:opacity-50"
    {...props}
  >
    <Plus className="size-5" /> Add
  </button>
)

function BaseInputTemplate(props: BaseInputTemplateProps) {
  const {
    id,
    htmlName,
    value,
    label,
    required,
    disabled,
    readonly,
    placeholder,
    schema,
    options,
    type,
    rawErrors,
    onChange,
    onChangeOverride,
    onBlur,
    onFocus
  } = props
  const suggestions = Array.isArray(schema.examples) ? (schema.examples as unknown[]).map(String) : []
  const input = (
    <Input
      list={suggestions.length ? `${id}-suggestions` : undefined}
      id={id}
      name={htmlName || id}
      aria-label={label}
      aria-invalid={!!rawErrors?.length}
      aria-describedby={rawErrors?.length ? `${id}-error` : undefined}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      placeholder={placeholder || undefined}
      autoComplete={typeof options.autocomplete === 'string' ? options.autocomplete : 'off'}
      {...getInputProps(schema, type, options)}
      value={(value as string | number | undefined) ?? ''}
      onChange={
        onChangeOverride ?? ((event) => onChange(event.target.value === '' ? options.emptyValue : event.target.value))
      }
      onBlur={(event) => onBlur(id, event.target.value)}
      onFocus={(event) => onFocus(id, event.target.value)}
    />
  )
  if (!suggestions.length) return input
  return (
    <>
      {input}
      <datalist id={`${id}-suggestions`}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  )
}

const FieldErrorTemplate = ({ errors, fieldPathId }: FieldErrorProps) =>
  errors?.length ? (
    <p id={`${fieldPathId.$id}-error`} role="alert" className="mt-1.5 text-sm text-destructive first-letter:uppercase">
      {errors.join('. ')}
    </p>
  ) : null

const DescriptionFieldTemplate = ({ description }: DescriptionFieldProps) =>
  description ? <Description>{description}</Description> : null
const FieldHelpTemplate = ({ help }: FieldHelpProps) =>
  help ? <span className="mt-0.5 block text-sm text-muted-foreground">{help}</span> : null

export const templates: Partial<TemplatesType> = {
  ObjectFieldTemplate,
  FieldTemplate,
  ArrayFieldTemplate,
  ArrayFieldItemTemplate,
  BaseInputTemplate,
  FieldErrorTemplate,
  FieldHelpTemplate,
  DescriptionFieldTemplate,
  WrapIfAdditionalTemplate: ({ children }) => <>{children}</>
}
