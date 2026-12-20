import { useParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { About } from '@/extensions/About'
import { addressOf } from '@/extensions/ExtensionList'
import { useExtension } from '@/extensions/useExtensions'

export function AboutPage() {
  const id = useParams().id!
  const { extension, isPending } = useExtension(id)
  return (
    <Page title={extension?.name} back={addressOf({ id })}>
      {extension ? (
        <About extension={extension} />
      ) : isPending ? (
        <Loading />
      ) : (
        <Message title="Can’t find this extension" />
      )}
    </Page>
  )
}
