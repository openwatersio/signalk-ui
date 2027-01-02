import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { useTitle } from '@/app/title'
import { Loading, Message } from '@/components/Message'
import { Description } from '@/plugins/About'
import { usePlugin } from '@/plugins/usePlugins'
import { queries } from '@/server/queries'

/** What a plugin's author says about it, with nothing around it. The phone apps show it in their own page about the plugin. */
export function ReadmePage() {
  const id = useParams().id!
  const { plugin, isPending, catalog } = usePlugin(id)
  const detail = useQuery(queries.detail(id))
  useTitle(plugin?.name)
  return (
    <main className="p-4">
      {/* The server can have a README saved when it can't reach the catalog that lists the plugin. */}
      {plugin || detail.data?.readme ? (
        <Description id={id} plugin={plugin} />
      ) : isPending || catalog.isPending || detail.isPending ? (
        <Loading />
      ) : (
        <Message title="Not found" />
      )}
    </main>
  )
}
