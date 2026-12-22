import { Page } from '@/components/Page'
import { features, lossesFrom } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'

export const FeaturesPage = () => (
  <Page title="Server features" back="/settings">
    <p className="mb-4 px-1 text-muted-foreground">
      Turning one off can stop apps and add-ons that use it. Changes take effect when Signal K restarts.
    </p>
    <ServerSettingsForm
      form={features}
      name="Server features"
      ask={(settings, form) => {
        const { losses, wayBack } = lossesFrom(settings, form)
        if (!losses.length) return
        return {
          title: losses.length === 1 ? `Turn off ${losses[0]!.title}?` : `Turn off ${losses.length} features?`,
          action: 'Turn off',
          body: (
            <div className="space-y-2">
              {losses.map(({ title, loss }) => (
                <p key={title}>
                  {losses.length > 1 && <span className="font-medium text-foreground">{title}: </span>}
                  {loss}
                </p>
              ))}
              {wayBack && <p className="font-medium text-foreground">{wayBack}</p>}
            </div>
          )
        }
      }}
    />
  </Page>
)
