import { Page } from '@/components/Page'
import { network } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'

export const NetworkPage = () => (
  <Page title="Network" back="/settings">
    <p className="mb-4 px-1 text-muted-foreground">Changes take effect when Signal K restarts.</p>
    <ServerSettingsForm form={network} name="Network settings" />
  </Page>
)
