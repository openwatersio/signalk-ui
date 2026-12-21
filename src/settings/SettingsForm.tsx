import { useEffect, useMemo, useState } from 'react'
import Form from '@rjsf/core'
import { deepEquals, type ErrorTransformer, type RJSFSchema, type UiSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { useBlocker } from 'react-router'
import { Confirm } from '@/components/Confirm'
import { SaveBar } from '@/components/SaveBar'
import { SearchField } from '@/components/SearchField'
import { asObject, withDefaults } from './defaults'
import type { SAVED } from './saved'
import { FindContext } from './find'
import { templates } from './templates'
import { widgets } from './widgets'
import { countFields } from './schema'

/** Forms longer than this get a search box. */
const LONG_FORM = 20
const FORM_ID = 'settings'

interface SettingsFormProps {
  schema: RJSFSchema
  uiSchema?: UiSchema
  configuration: unknown
  isSaving: boolean
  isFirstTime: boolean
  onSave: (configuration: Record<string, unknown>) => void
  /** Rewords validation errors that would otherwise read as rules. */
  transformErrors?: ErrorTransformer
  /** For a form that makes something new, such as "Add user". The button then always shows. */
  saveLabel?: string
}

export default function SettingsForm({
  schema: given,
  uiSchema,
  configuration,
  isSaving,
  isFirstTime,
  onSave,
  transformErrors,
  saveLabel
}: SettingsFormProps) {
  const schema = useMemo(() => asObject(given), [given])
  const saved = useMemo(() => withDefaults(schema, configuration), [schema, configuration])
  const [basis, setBasis] = useState(saved)
  const [data, setData] = useState(saved)
  const [find, setFind] = useState('')
  /** What was last sent. The server's copy can differ a little from it, such as with an id it gave. */
  const [sent, setSent] = useState<unknown>()
  const isChanged = !isSame(data, basis)

  // Settings can change elsewhere, or come back from a save. Take the new ones, unless that would lose what is being typed.
  if (saved !== basis && !deepEquals(saved, basis)) {
    setBasis(saved)
    if (!isChanged || isSame(data, sent)) setData(saved)
    setSent(undefined)
  }

  return (
    <div className="@container">
      {countFields(schema) > LONG_FORM && (
        <div className="mb-4">
          <SearchField label="Search these settings" value={find} onChange={setFind} />
        </div>
      )}
      <FindContext value={find}>
        <Form
          id={FORM_ID}
          schema={schema}
          uiSchema={uiSchema}
          formData={data}
          validator={validator}
          templates={templates}
          widgets={widgets}
          noHtml5Validate
          showErrorList={false}
          transformErrors={transformErrors}
          focusOnFirstError
          onChange={(event) => setData(event.formData as Record<string, unknown>)}
          onError={() => setFind('')}
          onSubmit={(event) => {
            setSent(event.formData)
            onSave(event.formData as Record<string, unknown>)
          }}
        >
          {/* An empty child stops the form adding its own button. */}
          <></>
        </Form>
      </FindContext>
      {(isChanged || isFirstTime || isSaving || saveLabel) && (
        <SaveBar
          form={FORM_ID}
          status={isSaving ? 'Saving…' : saveLabel ? '' : isChanged ? 'Not saved yet' : 'Not set up yet'}
          isSaving={isSaving}
          label={saveLabel ?? (isFirstTime ? 'Save and turn on' : 'Save')}
          onUndo={isChanged && !saveLabel ? () => setData(basis) : undefined}
        />
      )}
      <LeaveGuard when={isChanged && !isSaving} />
    </div>
  )
}

/** The form fills in unset fields as undefined, which is the same as leaving them out. */
const isSame = (a: unknown, b: unknown) =>
  deepEquals(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))

function LeaveGuard({ when }: { when: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when && currentLocation.pathname !== nextLocation.pathname && !(nextLocation.state as typeof SAVED | null)?.saved
  )
  useEffect(() => {
    if (!when) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [when])
  return (
    <Confirm
      open={blocker.state === 'blocked'}
      title="Leave without saving?"
      action="Leave"
      cancel="Keep editing"
      destructive
      onConfirm={() => blocker.proceed?.()}
      onClose={() => blocker.state === 'blocked' && blocker.reset()}
    >
      Your changes to these settings will be lost.
    </Confirm>
  )
}
