import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { network } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { BOAT_ADDRESS } from '@/settings/pages'

export const NetworkPage = () => (
  <Page title={network.file.title} back={BOAT_ADDRESS}>
    <Lead>{network.file.lead}</Lead>
    <ServerSettingsForm form={network} />
  </Page>
)
