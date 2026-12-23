import { useParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { About } from '@/addons/About'
import { addressOf } from '@/addons/AddonList'
import { useAddon } from '@/addons/useAddons'

export function AboutPage() {
  const id = useParams().id!
  const { addon, isPending } = useAddon(id)
  return (
    <Page wide title={addon?.name} back={addressOf({ id })}>
      {addon ? <About addon={addon} /> : isPending ? <Loading /> : <Message title="Can’t find this add-on" />}
    </Page>
  )
}
