import { useEffect } from 'react'
import { useParams } from 'react-router'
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
  const isHere = !!apps.data?.some((each) => each.id === id)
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
              It may have been turned off or uninstalled.
            </Message>
          )
        return <AppFrame key={app.id} app={app} />
      }}
    </Loaded>
  )
}
