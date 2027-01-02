import { Component, lazy, Suspense, type ReactNode } from 'react'
import { toast } from 'sonner'
import { LoadFailed, Loading, Message } from '@/components/Message'
import { ButtonLink } from '@/components/ButtonLink'
import { hasOwnScreen } from '@/plugins/model'
import { useSavePlugin } from '@/server/queries'
import type { ServerPlugin } from '@/server/types'
import { CustomPanel } from './CustomPanel'

/**
 * The form's own file didn't load: an update of this UI replaced it while the page was open, or Signal K is away. React
 * keeps the failure, so only a reload tries again.
 */
class NotLoaded extends Error {}

const SettingsForm = lazy(() =>
  import('./SettingsForm').catch((error: Error) => {
    throw new NotLoaded(error.message, { cause: error })
  })
)

/** A plugin's settings: its own screen if it has one, otherwise a form made from its schema. */
export function PluginSettings({ plugin }: { plugin: ServerPlugin }) {
  const save = useSavePlugin(plugin.id)
  const hasFields = Object.keys(plugin.schema?.properties ?? {}).length > 0
  if (hasOwnScreen(plugin)) return <CustomPanel plugin={plugin} />
  if (!hasFields) return <p className="px-1 text-muted-foreground">No settings</p>

  // A plugin can save null for its settings, which is none.
  const isFirstTime = plugin.data?.configuration == null && !plugin.data?.enabled
  return (
    <FormProblem plugin={plugin}>
      <Suspense fallback={<Loading />}>
        <SettingsForm
          schema={plugin.schema!}
          uiSchema={plugin.uiSchema}
          configuration={plugin.data?.configuration}
          isSaving={save.isPending}
          isFirstTime={isFirstTime}
          canSearch
          isPlugin
          onSave={(configuration) =>
            save.mutate(
              { ...plugin.data, configuration, ...(isFirstTime && { enabled: true }) },
              { onError: (error) => toast.error('Couldn’t save', { description: error.message }) }
            )
          }
        />
      </Suspense>
    </FormProblem>
  )
}

/**
 * Some schemas can't be turned into a form. That shouldn't take the rest of the page with it. React writes the error to
 * the browser's console. A form that didn't load isn't the plugin's doing.
 */
class FormProblem extends Component<{ plugin: ServerPlugin; children: ReactNode }, { error?: unknown }> {
  override state: { error?: unknown } = {}
  static getDerivedStateFromError = (error: unknown) => ({ error })
  override render() {
    const { error } = this.state
    if (error instanceof NotLoaded)
      return <LoadFailed what="the settings" error={error} onRetry={() => location.reload()} />
    if (!error) return this.props.children
    return (
      <Message
        title="These settings can’t be shown here"
        action={
          <ButtonLink
            variant="secondary"
            href={`/admin/#/apps/configuration/${encodeURIComponent(this.props.plugin.id)}`}
          >
            Open in the standard admin UI
          </ButtonLink>
        }
      >
        Something in how this plugin describes its settings isn’t supported.
      </Message>
    )
  }
}
