import { type ComponentType, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import Form, { getDefaultRegistry } from '@rjsf/core'
import {
  deepEquals,
  type ErrorSchema,
  type ErrorTransformer,
  type FieldProps,
  type RJSFSchema,
  type RJSFValidationError,
  toErrorList,
  type UiSchema
} from '@rjsf/utils'
import { customizeValidator } from '@rjsf/validator-ajv8'
import { LeaveGuard } from '@/components/LeaveGuard'
import { SaveBar } from '@/components/SaveBar'
import { SearchField } from '@/components/SearchField'
import { asObject, defaultsFor, withDefaults } from './defaults'
import { EmptyContext, useEmpty } from './empty'
import { AttemptContext, FindContext, SoughtContext } from './find'
import { templates } from './templates'
import { widgets } from './widgets'
import { countFields, explainRest, hasErrors } from './schema'

/** Searchable forms longer than this get a search box. */
const LONG_FORM = 20
const FORM_ID = 'settings'
/** Gives every error, which is what it takes to tell the ones on the page from the rest. */
const validator = customizeValidator({ suppressDuplicateFiltering: 'all' })

const NullField = getDefaultRegistry().fields.NullField as ComponentType<FieldProps>
/**
 * Plugins make headings from a setting that is always null. RJSF fills each in when the form opens, which would count as
 * a change that nobody made. A required one has to be there to save.
 */
const fields = { NullField: (props: FieldProps) => (props.required ? <NullField {...props} /> : null) }

interface SettingsFormProps {
  schema: RJSFSchema
  uiSchema?: UiSchema
  configuration: unknown
  /** Until the saved settings have been read back, so that the form takes the server's copy. */
  isSaving: boolean
  isFirstTime: boolean
  /** Returns false when nothing was sent, such as when it asks something first. */
  onSave: (configuration: Record<string, unknown>) => void | false
  /** Rewords validation errors that would otherwise read as rules. */
  transformErrors?: ErrorTransformer
  /** For a form that makes something new, such as "Add user". The button then always shows. */
  saveLabel?: string
  /** What hasn't happened yet, beside that button. */
  saveStatus?: string
  /** What goes above the form and changes a setting it doesn't show, which is saved along with the rest. */
  above?: (data: Record<string, unknown>, change: (more: Record<string, unknown>) => void) => ReactNode
  /** What the form becomes when one choice in it changes others, in place of what its library makes of that. */
  adjust?: (before: Record<string, unknown>, after: Record<string, unknown>) => Record<string, unknown>
  /** Gives a long form its own search box, which narrows the form where it is. */
  canSearch?: boolean
  /** For a plugin's settings, which fill in as they do in the standard admin UI: a menu of titled choices starts at its first. */
  isPlugin?: boolean
}

/**
 * Starts over on each page. One page can follow another with the same form, and what was typed for one connection or user
 * would then be saved to the next. Leaving asks first, except for an address typed by hand, which the router can't stop.
 */
export default function SettingsForm(props: SettingsFormProps) {
  return <PageForm key={useLocation().pathname} {...props} />
}

function PageForm({
  schema: given,
  uiSchema,
  configuration,
  isSaving,
  isFirstTime,
  onSave,
  transformErrors,
  saveLabel,
  saveStatus = 'Not added yet',
  above,
  adjust = (_before, after) => after,
  canSearch,
  isPlugin = false
}: SettingsFormProps) {
  const schema = useMemo(() => asObject(given), [given])
  const saved = useMemo(() => withDefaults(schema, configuration, isPlugin), [schema, configuration, isPlugin])
  const [basis, setBasis] = useState(saved)
  const [data, setData] = useState(saved)
  const [find, setFind] = useState('')
  /** What was last sent. The server's copy can differ a little from it, such as with an id it gave. */
  const [sent, setSent] = useState<unknown>()
  const [failed, setFailed] = useState<{ attempt: number; first?: RJSFValidationError }>({ attempt: 0 })
  const form = useRef<Form>(null)
  // RJSF's own `focusOnFirstError` looks for the setting before what it is in has opened.
  useEffect(() => {
    if (!failed.first) return
    try {
      form.current?.focusOnError(failed.first)
    } catch {
      // It throws when a setting's name has a quote in it. The error still shows.
    }
  }, [failed])
  /**
   * RJSF drops what it found wrong when the schema changes, such as when a list of choices arrives after Save. This
   * runs after RJSF has asked for that and before it draws, and puts back what was showing and is still wrong. Nobody
   * pressed Save, so nothing else is marked, and the cursor and the search stay where they are.
   */
  const drawn = useRef(schema)
  useLayoutEffect(() => {
    if (deepEquals(drawn.current, schema)) return
    drawn.current = schema
    const shown = form.current?.state.errorSchema
    if (!form.current || !shown || !hasErrors(shown)) return
    const errorSchema = stillWrong(form.current.validate(form.current.state.formData, schema).errorSchema, shown)
    const errors = toErrorList(errorSchema)
    form.current.setState({
      errors,
      errorSchema,
      schemaValidationErrors: errors,
      schemaValidationErrorSchema: errorSchema
    })
  }, [schema])
  const { empty, forget } = useEmpty(transformErrors)
  const isChanged = !isSame(data, basis)
  const setting = useSearchParams()[0].get('setting')

  // Settings can change elsewhere, or come back from a save. Take the new ones, unless that would lose what is being typed.
  if (saved !== basis && !deepEquals(saved, basis)) {
    setBasis(saved)
    if (!isChanged || isSame(data, sent)) setData(saved)
    setSent(undefined)
  }
  // A save is over once its settings have been read back, just above. One that was refused leaves nothing to take.
  const [wasSaving, setWasSaving] = useState(isSaving)
  if (wasSaving !== isSaving) {
    setWasSaving(isSaving)
    if (!isSaving) setSent(undefined)
  }

  return (
    <div className="@container">
      {above?.(data, (more) => setData((now) => ({ ...now, ...more })))}
      {canSearch && countFields(schema) > LONG_FORM && (
        <div className="mb-4">
          <SearchField label="Search these settings" value={find} onChange={setFind} />
        </div>
      )}
      <SoughtContext value={setting ? `root_${setting}` : undefined}>
        <FindContext value={find}>
          <AttemptContext value={failed.attempt}>
            <EmptyContext value={empty}>
              <Form
                ref={form}
                id={FORM_ID}
                schema={schema}
                uiSchema={uiSchema}
                formData={data}
                validator={validator}
                experimental_defaultFormStateBehavior={defaultsFor(isPlugin)}
                templates={templates}
                widgets={widgets}
                fields={fields}
                noHtml5Validate
                showErrorList={false}
                transformErrors={(errors, ui) => {
                  const rest = explainRest(errors, ui)
                  return transformErrors?.(rest, ui) ?? rest
                }}
                onChange={({ formData }) => setData((now) => adjust(now, formData as Record<string, unknown>))}
                onError={([first]) => {
                  setFind('')
                  setFailed(({ attempt }) => ({ attempt: attempt + 1, first }))
                }}
                onSubmit={(event) => {
                  if (onSave(event.formData as Record<string, unknown>) !== false) setSent(event.formData)
                }}
              >
                {/* An empty child stops the form adding its own button. */}
                <></>
              </Form>
            </EmptyContext>
          </AttemptContext>
        </FindContext>
      </SoughtContext>
      {(isChanged || isFirstTime || isSaving || saveLabel) && (
        <SaveBar
          form={FORM_ID}
          status={isSaving ? 'Saving…' : saveLabel ? saveStatus : isChanged ? 'Not saved yet' : 'Not set up yet'}
          isSaving={isSaving}
          label={saveLabel ?? (isFirstTime ? 'Save and enable' : 'Save')}
          onCancel={
            isChanged && !saveLabel
              ? () => {
                  setData(basis)
                  forget()
                }
              : undefined
          }
        />
      )}
      <LeaveGuard when={isChanged} isSaving={isSaving} />
    </div>
  )
}

/** The form fills in unset fields as undefined, which is the same as leaving them out. */
const isSame = (a: unknown, b: unknown) =>
  deepEquals(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))

/** What is wrong now, of what was showing. */
function stillWrong(now: ErrorSchema, shown: ErrorSchema): ErrorSchema {
  const kept: Record<string, unknown> = {}
  for (const [key, found] of Object.entries(now)) {
    const was = (shown as Record<string, unknown>)[key]
    if (key === '__errors') {
      if (Array.isArray(was) && was.length) kept[key] = found
    } else if (was) kept[key] = stillWrong(found as ErrorSchema, was as ErrorSchema)
  }
  return kept as ErrorSchema
}
