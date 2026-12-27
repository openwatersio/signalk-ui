import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { features, lossesFrom } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { BOAT_ADDRESS } from '@/settings/pages'

export const FeaturesPage = () => (
  <Page title="Server features" back={BOAT_ADDRESS}>
    <Lead>Disabling one can stop apps and plugins that use it. Changes take effect when Signal K restarts.</Lead>
    <ServerSettingsForm
      form={features}
      name="Server features"
      ask={(settings, form) => {
        const { losses, wayBack } = lossesFrom(settings, form)
        if (!losses.length) return
        return {
          title: losses.length === 1 ? `Disable ${losses[0]!.title}?` : `Disable ${losses.length} features?`,
          action: 'Disable',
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
