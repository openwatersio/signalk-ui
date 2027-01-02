import { Component, lazy, Suspense, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Loading, Message } from '@/components/Message'
import { ButtonLink } from '@/components/ButtonLink'
import { hasOwnScreen } from '@/plugins/model'
import { useSavePlugin } from '@/server/queries'
import type { ServerPlugin } from '@/server/types'
import { CustomPanel } from './CustomPanel'

const SettingsForm = lazy(() => import('./SettingsForm'))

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

/** Some schemas can't be turned into a form. That shouldn't take the rest of the page with it. */
class FormProblem extends Component<{ plugin: ServerPlugin; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() {
    if (!this.state.failed) return this.props.children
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
