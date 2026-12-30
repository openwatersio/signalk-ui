import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { questionFor } from '@/settings/binding'
import { features, lossesFrom } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { BOAT_ADDRESS } from '@/settings/pages'

export const FeaturesPage = () => (
  <Page title={features.file.title} back={BOAT_ADDRESS}>
    <Lead>{features.file.lead}</Lead>
    <ServerSettingsForm
      form={features}
      ask={(settings, form) => {
        const { losses, wayBack } = lossesFrom(settings, form)
        const question = questionFor(features.file, losses)
        if (!question) return
        return {
          ...question,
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
