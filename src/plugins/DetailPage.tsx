import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { Loaded, Loading, Message } from '@/components/Message'
import { nameUnder } from '@/app/title'
import { Page } from '@/components/Page'
import { queries } from '@/server/queries'
import type { StoreDetail } from '@/server/types'
import { SavedNotice } from './About'
import { addressOf } from './PluginList'
import type { Plugin } from './model'
import { usePlugin } from './usePlugins'

/** A page under a plugin's About, made from what the catalog says about it. */
export function DetailPage({
  title,
  children
}: {
  title: string
  children: (detail: StoreDetail, plugin: Plugin) => ReactNode
}) {
  const id = useParams().id!
  const { plugin, isPending, catalog } = usePlugin(id)
  const detail = useQuery(queries.detail(id))
  return (
    // Before it's installed, a plugin's own page is its About.
    <Page
      title={title}
      name={nameUnder(title, plugin?.name)}
      back={addressOf({ id }, plugin?.installed ? 'about' : undefined)}
    >
      {plugin ? (
        <Loaded query={detail} what="the details">
          {(data) => (
            <>
              <div className="-mt-6 mb-5 empty:hidden">
                <SavedNotice detail={data} />
              </div>
              {children(data, plugin)}
            </>
          )}
        </Loaded>
      ) : isPending || catalog.isPending ? (
        // One that isn't installed is only known once the catalog has loaded.
        <Loading />
      ) : (
        <Message title="Not found" />
      )}
    </Page>
  )
}
