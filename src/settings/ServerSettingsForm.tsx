import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading } from '@/components/Message'
import { queries, useSaveServerSettings } from '@/server/queries'
import type { ServerSettings } from '@/server/types'
import { restartFor } from './binding'
import type { ServerForm } from './server'

const SettingsForm = lazy(() => import('./SettingsForm'))

interface Question {
  title: string
  body: React.ReactNode
  action: string
}

interface ServerSettingsFormProps {
  form: ServerForm
  /** Something to confirm before saving. */
  ask?: (settings: ServerSettings, form: Record<string, unknown>) => Question | undefined
}

/** A page's part of the server's settings. They take effect when Signal K restarts. */
export function ServerSettingsForm({ form, ask }: ServerSettingsFormProps) {
  const settings = useQuery(queries.serverSettings)
  const save = useSaveServerSettings()
  const [asking, setAsking] = useState<Question & { form: Record<string, unknown>; settings: ServerSettings }>()
  // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
  const send = (values: Record<string, unknown>, current: ServerSettings) =>
    void save.mutateAsync(form.toServer(values, current)).then(
      () => {
        const waiting = restartFor(form.file, current, values)
        if (waiting) needsRestartFor(waiting)
      },
      (problem: Error) => toast.error('Couldn’t save', { description: problem.message })
    )
  return (
    <Loaded query={settings} what="the settings">
      {(current) => (
        <Suspense fallback={<Loading />}>
          <SettingsForm
            schema={form.schema(current)}
            configuration={form.toForm(current)}
            isSaving={save.isPending}
            isFirstTime={false}
            onSave={(values) => {
              const question = ask?.(current, values)
              if (!question) return send(values, current)
              setAsking({ ...question, form: values, settings: current })
              return false
            }}
          />
          {asking && (
            <Confirm
              open
              title={asking.title}
              action={asking.action}
              destructive
              // With the settings the question was about, so what is sent is what was asked.
              onConfirm={() => send(asking.form, asking.settings)}
              onClose={() => setAsking(undefined)}
            >
              {asking.body}
            </Confirm>
          )}
        </Suspense>
      )}
    </Loaded>
  )
}
