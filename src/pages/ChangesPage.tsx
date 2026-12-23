import { lazy, Suspense } from 'react'
import { Loading, Message } from '@/components/Message'
import { DetailPage } from '@/addons/DetailPage'

const Readme = lazy(() => import('@/addons/Readme'))

/** What changed in each version of an add-on, as its author wrote it. */
export function ChangesPage() {
  return (
    <DetailPage title="What’s new">
      {(detail, addon) =>
        // Without release notes the server makes a list of version numbers, which Choose a version already shows.
        detail.changelogFormat === 'markdown' && detail.changelog?.trim() ? (
          <>
            <p className="max-w-prose px-1 pb-3 text-muted-foreground">
              The release notes of {addon.name}, as its author wrote them.
            </p>
            <Suspense fallback={<Loading />}>
              <Readme text={detail.changelog} website={detail.githubUrl || addon.website} keepsTitles />
            </Suspense>
          </>
        ) : (
          <Message title="No release notes">The author of {addon.name} hasn’t written any.</Message>
        )
      }
    </DetailPage>
  )
}
