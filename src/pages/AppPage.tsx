import { useEffect } from 'react'
import { useParams } from 'react-router'
import { useTitle } from '@/app/title'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Message } from '@/components/Message'
import { AppFrame } from '@/home/AppFrame'
import { useApps } from '@/home/useApps'
import { useLayout } from '@/home/useLayout'

/** An app, filling everything beside the menu. Home in the menu is the way back. */
export function AppPage() {
  const { id } = useParams()
  const apps = useApps()
  const { markUsed, isPending } = useLayout()
  const here = apps.data?.find((each) => each.id === id)
  const isHere = !!here
  // An app has no page frame to name it.
  useTitle(here?.name)
  useEffect(() => {
    if (id && isHere && !isPending) markUsed(id)
  }, [id, isHere, isPending, markUsed])
  return (
    <Loaded query={apps} what="this app">
      {(found) => {
        const app = found.find((each) => each.id === id)
        if (!app)
          return (
            <Message title="This app isn’t here" action={<ButtonLink to="/">See the boat’s apps</ButtonLink>}>
              It may have been disabled or uninstalled.
            </Message>
          )
        return <AppFrame app={app} />
      }}
    </Loaded>
  )
}
