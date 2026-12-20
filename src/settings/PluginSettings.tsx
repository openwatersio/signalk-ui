import { Component, lazy, Suspense, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { useSavePlugin } from '@/server/queries'
import type { Plugin } from '@/server/types'
import { CustomPanel } from './CustomPanel'

const SettingsForm = lazy(() => import('./SettingsForm'))

/** A plugin's settings: its own screen if it has one, otherwise a form made from its schema. */
export function PluginSettings({ plugin }: { plugin: Plugin }) {
  const save = useSavePlugin(plugin.id)
  const isCustom = plugin.keywords?.includes('signalk-plugin-configurator')
  const hasFields = Object.keys(plugin.schema?.properties ?? {}).length > 0
  if (isCustom) return <CustomPanel plugin={plugin} />
  if (!hasFields) return <p className="px-1 text-muted-foreground">This extension has no settings.</p>

  const isFirstTime = plugin.data?.configuration === undefined && !plugin.data?.enabled
  return (
    <FormProblem plugin={plugin}>
      <Suspense fallback={<Loading />}>
        <SettingsForm
          schema={plugin.schema!}
          uiSchema={plugin.uiSchema}
          configuration={plugin.data?.configuration}
          isSaving={save.isPending}
          isFirstTime={isFirstTime}
          onSave={(configuration) =>
            save.mutate(
              { ...plugin.data, configuration, ...(isFirstTime && { enabled: true }) },
              {
                onSuccess: () => toast.success(isFirstTime ? 'Saved and turned on' : 'Saved'),
                onError: (error) => toast.error('Couldn’t save', { description: error.message })
              }
            )
          }
        />
      </Suspense>
    </FormProblem>
  )
}

/** Some schemas can't be turned into a form. That shouldn't take the rest of the page with it. */
class FormProblem extends Component<{ plugin: Plugin; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <Message
        title="These settings can’t be shown here"
        action={
          <Button
            variant="secondary"
            nativeButton={false}
            render={<a href={`/admin/#/apps/configuration/${encodeURIComponent(this.props.plugin.id)}`} />}
          >
            Open in the standard admin UI
          </Button>
        }
      >
        Something in how this extension describes its settings isn’t supported.
      </Message>
    )
  }
}
