import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { Loaded, Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { queries } from '@/server/queries'
import type { StoreDetail } from '@/server/types'
import { SavedNotice } from './About'
import { addressOf } from './AddonList'
import type { Addon } from './model'
import { useAddon } from './useAddons'

/** A page under an add-on's About, made from what the catalog says about it. */
export function DetailPage({
  title,
  children
}: {
  title: string
  children: (detail: StoreDetail, addon: Addon) => ReactNode
}) {
  const id = useParams().id!
  const { addon, isPending, catalog } = useAddon(id)
  const detail = useQuery(queries.detail(id))
  return (
    // Before it's installed, an add-on's own page is its About.
    <Page title={title} back={addressOf({ id }, addon?.installed ? 'about' : undefined)}>
      {addon ? (
        <Loaded query={detail} what="the details">
          {(data) => (
            <>
              <div className="-mt-6 mb-5 empty:hidden">
                <SavedNotice detail={data} />
              </div>
              {children(data, addon)}
            </>
          )}
        </Loaded>
      ) : isPending || catalog.isPending ? (
        // One that isn't installed is only known once the catalog has loaded.
        <Loading />
      ) : (
        <Message title="Can’t find this add-on" />
      )}
    </Page>
  )
}
