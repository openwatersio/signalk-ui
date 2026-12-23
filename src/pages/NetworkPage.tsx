import { Page } from '@/components/Page'
import { network } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'

export const NetworkPage = () => (
  <Page title="Network" back="/settings">
    <p className="mb-4 px-1 text-muted-foreground">
      How devices and apps reach Signal K. Changes take effect when it restarts.
    </p>
    <ServerSettingsForm form={network} name="Network settings" />
  </Page>
)
