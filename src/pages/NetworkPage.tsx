import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { network } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { BOAT_ADDRESS } from '@/settings/pages'

export const NetworkPage = () => (
  <Page title="Network" back={BOAT_ADDRESS}>
    <Lead>Changes take effect when Signal K restarts.</Lead>
    <ServerSettingsForm form={network} name="Network settings" />
  </Page>
)
