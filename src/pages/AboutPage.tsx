import { useParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { About } from '@/plugins/About'
import { addressOf } from '@/plugins/PluginList'
import { usePlugin } from '@/plugins/usePlugins'

export function AboutPage() {
  const id = useParams().id!
  const { plugin, isPending } = usePlugin(id)
  return (
    <Page wide title={plugin?.name} back={addressOf({ id })}>
      {plugin ? <About plugin={plugin} /> : isPending ? <Loading /> : <Message title="Not found" />}
    </Page>
  )
}
