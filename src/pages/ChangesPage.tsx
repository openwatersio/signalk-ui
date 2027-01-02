import { Lead } from '@/components/Lead'
import { lazy, Suspense } from 'react'
import { Loading, Message } from '@/components/Message'
import { DetailPage } from '@/plugins/DetailPage'

const Readme = lazy(() => import('@/plugins/Readme'))

/** What changed in each version of a plugin, as its author wrote it. */
export function ChangesPage() {
  return (
    <DetailPage title="What’s new">
      {(detail, plugin) =>
        // Without release notes the server makes a list of version numbers, which Versions already shows.
        detail.changelogFormat === 'markdown' && detail.changelog?.trim() ? (
          <>
            <Lead>The release notes of {plugin.name}, as its author wrote them.</Lead>
            <Suspense fallback={<Loading />}>
              <Readme text={detail.changelog} website={detail.githubUrl || plugin.website} keepsTitles />
            </Suspense>
          </>
        ) : (
          <Message title="No release notes">The author of {plugin.name} hasn’t written any.</Message>
        )
      }
    </DetailPage>
  )
}
