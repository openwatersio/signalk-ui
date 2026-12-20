import { useEffect, useMemo, useState } from 'react'
import Form from '@rjsf/core'
import { deepEquals, type ErrorTransformer, type RJSFSchema, type UiSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { useBlocker } from 'react-router'
import { Confirm } from '@/components/Confirm'
import { Spinner } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Button } from '@/components/ui/button'
import { asObject, withDefaults } from './defaults'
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
}

export default function SettingsForm({
  schema: given,
  uiSchema,
  configuration,
  isSaving,
  isFirstTime,
  onSave,
  transformErrors
}: SettingsFormProps) {
  const schema = useMemo(() => asObject(given), [given])
  const saved = useMemo(() => withDefaults(schema, configuration), [schema, configuration])
  const [basis, setBasis] = useState(saved)
  const [data, setData] = useState(saved)
  const [find, setFind] = useState('')
  const isChanged = !deepEquals(data, basis)

  // Settings can change elsewhere. Take the new ones, unless that would lose what is being typed.
  if (saved !== basis && !deepEquals(saved, basis)) {
    setBasis(saved)
    if (!isChanged) setData(saved)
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
          onSubmit={(event) => onSave(event.formData as Record<string, unknown>)}
        >
          {/* An empty child stops the form adding its own button. */}
          <></>
        </Form>
      </FindContext>
      {(isChanged || isFirstTime || isSaving) && (
        <div className="sticky bottom-4 z-10 mt-6 flex items-center gap-2 rounded-card bg-popover p-3 pl-5 shadow-lg ring-1 ring-foreground/10">
          <p className="mr-auto min-w-0 truncate text-muted-foreground">
            {isChanged ? 'Not saved yet' : isSaving ? 'Saving…' : 'Not set up yet'}
          </p>
          {isChanged && (
            <Button variant="ghost" onClick={() => setData(basis)}>
              Undo
            </Button>
          )}
          <Button type="submit" form={FORM_ID} disabled={isSaving}>
            {isSaving && <Spinner className="text-current" />}
            {isFirstTime ? 'Save and turn on' : 'Save'}
          </Button>
        </div>
      )}
      <LeaveGuard when={isChanged && !isSaving} />
    </div>
  )
}

function LeaveGuard({ when }: { when: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => when && currentLocation.pathname !== nextLocation.pathname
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
