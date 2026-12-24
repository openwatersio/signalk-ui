import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { network } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'

export const NetworkPage = () => (
  <Page title="Network" back="/settings">
    <Lead>Changes take effect when Signal K restarts.</Lead>
    <ServerSettingsForm form={network} name="Network settings" />
  </Page>
)
