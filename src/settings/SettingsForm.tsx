import { type ComponentType, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import Form, { getDefaultRegistry } from '@rjsf/core'
import {
  deepEquals,
  type ErrorTransformer,
  type FieldProps,
  type RJSFSchema,
  type RJSFValidationError,
  type UiSchema
} from '@rjsf/utils'
import { customizeValidator } from '@rjsf/validator-ajv8'
import { LeaveGuard } from '@/components/LeaveGuard'
import { SaveBar } from '@/components/SaveBar'
import { SearchField } from '@/components/SearchField'
import { asObject, withDefaults } from './defaults'
import { AttemptContext, FindContext, SoughtContext } from './find'
import { templates } from './templates'
import { useLeftEmpty } from './useLeftEmpty'
import { widgets } from './widgets'
import { countFields, explainRest } from './schema'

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
  /** Gives a long form its own search box, for settings that Settings doesn't search. */
  canSearch?: boolean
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
  canSearch
}: SettingsFormProps) {
  const schema = useMemo(() => asObject(given), [given])
  const saved = useMemo(() => withDefaults(schema, configuration), [schema, configuration])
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
  const reword: ErrorTransformer = useCallback(
    (errors, ui) => {
      const rest = explainRest(errors, ui)
      return transformErrors?.(rest, ui) ?? rest
    },
    [transformErrors]
  )
  const { errors, leave, forget } = useLeftEmpty({ schema, uiSchema, data, validator, transformErrors: reword })
  const isChanged = !isSame(data, basis)
  const setting = useSearchParams()[0].get('setting')

  // Settings can change elsewhere, or come back from a save. Take the new ones, unless that would lose what is being typed.
  if (saved !== basis && !deepEquals(saved, basis)) {
    setBasis(saved)
    if (!isChanged || isSame(data, sent)) setData(saved)
    setSent(undefined)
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
            <Form
              ref={form}
              id={FORM_ID}
              schema={schema}
              uiSchema={uiSchema}
              formData={data}
              validator={validator}
              templates={templates}
              widgets={widgets}
              fields={fields}
              noHtml5Validate
              showErrorList={false}
              transformErrors={reword}
              extraErrors={errors}
              onBlur={leave}
              onChange={(event) => setData(event.formData as Record<string, unknown>)}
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
