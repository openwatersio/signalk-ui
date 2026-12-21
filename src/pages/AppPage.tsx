import { useEffect } from 'react'
import { useParams } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Message } from '@/components/Message'
import { useApps } from '@/dashboard/useApps'
import { useLayout } from '@/dashboard/useLayout'

// Everything a page can normally do, except replace this UI in the tab on its own, which would leave no way back.
// A link someone touches still can: App Dock refuses to be framed and offers one.
// The app stays on the same address as this UI, so it's signed in as the same person. This is not a security boundary.
const SANDBOX = [
  'allow-same-origin',
  'allow-scripts',
  'allow-forms',
  'allow-modals',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-downloads',
  'allow-pointer-lock',
  'allow-orientation-lock',
  'allow-presentation',
  'allow-top-navigation-by-user-activation'
].join(' ')

/** An app, filling everything beside the menu. Dashboard in the menu is the way back. */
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
        return (
          <iframe
            key={app.id}
            src={app.open}
            title={app.name}
            sandbox={SANDBOX}
            allowFullScreen
            className="block size-full border-0"
          />
        )
      }}
    </Loaded>
  )
}
