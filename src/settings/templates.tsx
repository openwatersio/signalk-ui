import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import {
  getInputProps,
  getUiOptions,
  optionsList,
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
import { Plus, Trash2 } from 'lucide-react'
import Markdown, { type Components } from 'react-markdown'
import { cn } from 'cn'
import { Card } from '@/components/Card'
import { Section } from '@/components/Page'
import { MoveHandle, SortableList, useSortableRow } from '@/components/Sortable'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthorsLink, nameHeadings } from '@/plugins/AuthorsLink'
import { Disclosure } from './Disclosure'
import { FieldContext, useLeftEmpty } from './empty'
import { FindContext, SoughtContext } from './find'
import { hasErrors, isGroup, itemName, mentions, NOT_LISTED, summaryOf, titleOf } from './schema'
import { useSought } from './useSought'

/*
 * How a plugin's schema becomes a form.
 *
 * Single settings are rows in a card. A group gets its heading and its card from whatever contains it, so a group only
 * ever renders rows. At the top level a group is a section, or a row that opens when there are many. Deeper down it
 * is always a row that opens.
 */

/** More groups than this at the top level are closed to begin with. */
const MANY_GROUPS = 6

const REHYPE = [nameHeadings]
const COMPONENTS: Components = { a: ({ href, title, children }) => <AuthorsLink {...{ href, title, children }} /> }

const Description = ({ children }: { children?: ReactNode }) =>
  typeof children === 'string' ? (
    <div className="readme">
      <Markdown rehypePlugins={REHYPE} components={COMPONENTS}>
        {children}
      </Markdown>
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
      isWrong={hasErrors(errorSchema?.[p.name])}
      forceOpen={(isTop && !!find && shown.length <= 3) || !!sought?.startsWith(`${fieldPathId.$id}_${p.name}_`)}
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
    rawErrors,
    help,
    displayLabel,
    schema,
    uiSchema,
    fieldPathId,
    registry,
    formData
  } = props
  const { className: marked, ...sought } = useSought(id, use(SoughtContext) === id)
  const isMenu = registry.schemaUtils.isSelect(schema)
  // One saved earlier may no longer be among the choices, and the menu then shows none.
  const isUnlisted =
    isMenu && formData !== undefined && !optionsList(schema, uiSchema)?.some((o) => o.value === formData)
  const { message, leave } = useLeftEmpty(
    String(fieldPathId.path.at(-1)),
    !!required,
    formData === undefined || isUnlisted
  )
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
      </label>
      {rawDescription && <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>}
      {help}
    </span>
  )
  return (
    <WrapIfAdditional {...props}>
      <div
        {...sought}
        className={cn(
          'flex min-h-14 gap-x-6 gap-y-2 px-4 py-2.5',
          isSwitch ? 'items-center' : 'flex-col justify-center',
          !isSwitch && !isWide && '@xl:flex-row @xl:items-center',
          marked
        )}
      >
        {displayLabel || isSwitch ? text : null}
        <div
          className={cn('min-w-0', isSwitch ? 'flex-none' : 'w-full', !isSwitch && !isWide && '@xl:w-72 @xl:flex-none')}
          onBlur={({ currentTarget, target, relatedTarget }) => {
            // Opening a menu takes the focus into it, and from one choice to the next, which isn't leaving it.
            const isInMenu = !currentTarget.contains(target) || target.getAttribute('aria-expanded') === 'true'
            if (!isInMenu && !currentTarget.contains(relatedTarget)) leave()
          }}
        >
          <FieldContext value={{ isEmpty: !!message, leave }}>{children}</FieldContext>
          {message && !rawErrors?.length ? <ErrorText id={id}>{isUnlisted ? NOT_LISTED : message}</ErrorText> : errors}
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
        title="Remove"
        disabled={disabled || readonly}
        onClick={onRemoveProperty}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

const ListContext = createContext<{ values: unknown[]; justAdded: boolean }>({
  values: [],
  justAdded: false
})

function ArrayFieldTemplate({
  title,
  schema,
  uiSchema,
  items,
  canAdd,
  onAddClick,
  disabled,
  readonly,
  formData,
  fieldPathId
}: ArrayFieldTemplateProps) {
  const [justAdded, setJustAdded] = useState(false)
  const ids = items.map((item) => String(item.key))
  // RJSF gives a template only steps of one place. Each of its items carries what makes one.
  const step = (items[0] as ReactElement<{ handleReorderItems?: Reorder }> | undefined)?.props.handleReorderItems
  /** The item that was dropped, and the place it still has to reach. */
  const droppedRef = useRef<{ id: string; to: number }>(undefined)
  // One place at a time, each after RJSF has drawn the last: it moves an item's errors right only over one place.
  const order = ids.join()
  const stepOn = () => {
    const dropped = droppedRef.current
    const at = dropped ? ids.indexOf(dropped.id) : -1
    if (!dropped || !step || at < 0 || at === dropped.to) droppedRef.current = undefined
    else step(undefined, at, at + Math.sign(dropped.to - at))
  }
  const stepOnEvent = useEffectEvent(stepOn)
  useEffect(() => stepOnEvent(), [order])
  const content = (
    <ListContext value={{ values: (formData as unknown[] | undefined) ?? [], justAdded }}>
      <SortableList
        ids={ids}
        onMove={(from, to) => {
          droppedRef.current = { id: ids[from]!, to }
          stepOn()
        }}
      >
        {items}
      </SortableList>
      {canAdd && (
        <AddButton
          to={titleOf(title, schema, uiSchema)}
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

type Reorder = (event: undefined, from: number, to: number) => void

function ArrayFieldItemTemplate({
  children,
  index,
  itemKey,
  schema,
  uiSchema,
  buttonsProps: b,
  hasToolbar
}: ArrayFieldItemTemplateProps) {
  const { values, justAdded } = use(ListContext)
  // RJSF gives an item's errors only to the field inside it, not to this or to the list.
  const errors = (children as ReactElement<{ errorSchema?: unknown }>).props.errorSchema
  const isOff = b.disabled || b.readonly
  const canMove = hasToolbar && (b.hasMoveUp || b.hasMoveDown)
  const { ref, style, isDragging, grip } = useSortableRow(itemKey, isOff || !canMove)
  const name = itemName(values[index], index, schema, uiSchema)
  const handle = canMove && (
    <MoveHandle
      name={name}
      index={index}
      canUp={b.hasMoveUp}
      canDown={b.hasMoveDown}
      disabled={isOff}
      grip={grip}
      // Without the press, which RJSF would take the focus from.
      onMove={(by) => (by < 0 ? b.onMoveUpItem() : b.onMoveDownItem())}
    />
  )
  const remove = hasToolbar && b.hasRemove && (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Remove ${name}`}
      title="Remove"
      disabled={isOff}
      onClick={b.onRemoveItem}
    >
      <Trash2 />
    </Button>
  )
  const dragged = isDragging && 'relative z-10 bg-card shadow-md'
  if (!isGroup(schema))
    return (
      <div ref={ref} style={style} className={cn('flex items-center gap-1 border-b py-2 pr-2 pl-4', dragged)}>
        {children}
        {remove}
        {handle}
      </div>
    )
  return (
    <Disclosure
      ref={ref}
      style={style}
      className={cn(dragged)}
      title={name}
      summary={summaryOf(values[index])}
      end={handle}
      defaultOpen={justAdded && index === values.length - 1}
      isWrong={hasErrors(errors)}
    >
      {children}
      {remove && <div className="flex justify-end border-t px-2 py-1">{remove}</div>}
    </Disclosure>
  )
}

/** `to` names the list for a screen reader, which reads the button away from the heading above it. */
const AddButton = ({ to, ...props }: { to?: string; onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    aria-label={to ? `Add to ${to}` : undefined}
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
  const isWrong = use(FieldContext).isEmpty || !!rawErrors?.length
  const suggestions = Array.isArray(schema.examples) ? (schema.examples as unknown[]).map(String) : []
  const input = (
    <Input
      list={suggestions.length ? `${id}-suggestions` : undefined}
      id={id}
      name={htmlName || id}
      aria-label={label}
      aria-invalid={isWrong}
      aria-describedby={isWrong ? `${id}-error` : undefined}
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

const ErrorText = ({ id, children }: { id: string; children: ReactNode }) => (
  <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-destructive first-letter:uppercase">
    {children}
  </p>
)

const FieldErrorTemplate = ({ errors, fieldPathId }: FieldErrorProps) =>
  errors?.length ? <ErrorText id={fieldPathId.$id}>{errors.join('. ')}</ErrorText> : null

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
