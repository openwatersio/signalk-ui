import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading } from '@/components/Message'
import { queries, useSaveServerSettings } from '@/server/queries'
import type { ServerSettings } from '@/server/types'
import type { ServerForm } from './server'

const SettingsForm = lazy(() => import('./SettingsForm'))

interface Question {
  title: string
  body: React.ReactNode
  action: string
}

interface ServerSettingsFormProps {
  form: ServerForm
  /** Names the settings in the restart bar, such as "Network settings". */
  name: string
  /** Something to confirm before saving. */
  ask?: (settings: ServerSettings, form: Record<string, unknown>) => Question | undefined
}

/** A page's part of the server's settings. They take effect when Signal K restarts. */
export function ServerSettingsForm({ form, name, ask }: ServerSettingsFormProps) {
  const settings = useQuery(queries.serverSettings)
  const save = useSaveServerSettings()
  const [asking, setAsking] = useState<Question & { form: Record<string, unknown> }>()
  // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
  const send = (values: Record<string, unknown>) =>
    void save.mutateAsync(form.toServer(values)).then(
      () => {
        needsRestartFor(name)
        toast.success('Saved')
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
              if (!question) return send(values)
              setAsking({ ...question, form: values })
              return false
            }}
          />
          {asking && (
            <Confirm
              open
              title={asking.title}
              action={asking.action}
              destructive
              onConfirm={() => send(asking.form)}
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
