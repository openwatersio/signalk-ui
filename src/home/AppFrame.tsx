import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { useConnectionState } from '@/server/connection'
import { hasPage } from '@/server/http'
import type { App } from './model'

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

// An app on an old tablet over a boat's Wi-Fi takes a while, and longer than this looks broken.
const PATIENCE_MS = 20_000
// An app that never finishes loading, such as one with a camera's picture, can be used once its page has been read.
const LOOK_MS = 3000

/** An app's own page, running inside this one and filling whatever holds it, or what happened to it. */
export function AppFrame({ app }: { app: App }) {
  const [attempt, setAttempt] = useState(0)
  return (
    // Opaque, with nothing of what is behind it: in dark colors an app is blended with what it is on.
    <div className="relative isolate size-full overflow-hidden bg-(--solid)">
      <Attempt key={`${attempt} ${app.id}`} app={app} onRetry={() => setAttempt((count) => count + 1)} />
    </div>
  )
}

/** One try at loading an app. */
function Attempt({ app, onRetry }: { app: App; onRetry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  // What the frame has: the app's page, or one that can't be looked into. That is the browser's own error page, or another
  // site the app led to. Only the first counts, since an app can lead to another site later.
  const [page, setPage] = useState<'app' | 'closed'>()
  // A frame says it has loaded when the server answered with an error, and Safari's says nothing when there was no answer,
  // so the server is asked for the page as well.
  const [answer, setAnswer] = useState<'yes' | 'no' | 'none'>()
  const [isSlow, setIsSlow] = useState(false)
  const [hasLooked, setHasLooked] = useState(false)

  // With no answer about the page, the frame may still have it. Safari's doesn't say when it hasn't, so it is looked into.
  const hasFailed = answer === 'no' || (answer === 'none' && (page === 'closed' || (!page && hasLooked)))
  const isReady =
    !hasFailed &&
    (page === 'app' || // A server that never says is taken for one that would have said yes, since something did load.
      (page === 'closed' && (answer === 'yes' || isSlow)))

  useEffect(() => {
    const asking = new AbortController()
    void hasPage(app.open, asking.signal).then((found) => asking.signal.aborted || setAnswer(found))
    return () => asking.abort()
  }, [app.open])
  const isSettled = isReady || (hasFailed && !(answer === 'none' && !page))
  useEffect(() => {
    if (isSettled) return
    const timer = setTimeout(() => setIsSlow(true), PATIENCE_MS)
    const looking = setInterval(() => {
      const content = frame.current?.contentDocument
      if (content && content.URL !== 'about:blank' && content.readyState !== 'loading') setPage((now) => now ?? 'app')
      setHasLooked(true)
    }, LOOK_MS)
    return () => {
      clearTimeout(timer)
      clearInterval(looking)
    }
  }, [isSettled])
  // An app that failed while the boat was out of reach is tried again when it is back.
  const isLost = useConnectionState() === 'lost'
  const wasLost = useRef(isLost)
  useEffect(() => {
    if (wasLost.current && !isLost && (hasFailed || (isSlow && !isReady))) onRetry()
    wasLost.current = isLost
  }, [isLost, hasFailed, isSlow, isReady, onRetry])

  return (
    <>
      <iframe
        ref={frame}
        src={app.open}
        title={app.name}
        sandbox={SANDBOX}
        allowFullScreen
        className="block size-full border-0"
        onLoad={(event) => {
          const next = event.currentTarget.contentDocument ? 'app' : 'closed'
          setPage((now) => now ?? next)
        }}
      />
      {!isReady && (
        <InPlace>
          {hasFailed || isSlow ? (
            <Message
              title={hasFailed ? `${app.name} didn’t load` : `${app.name} is taking a long time`}
              action={<Button onClick={onRetry}>Try again</Button>}
            />
          ) : (
            <Loading label={`Loading ${app.name}`} />
          )}
        </InPlace>
      )}
    </>
  )
}

/** What stands in an app's place while there is none to see. */
export function InPlace({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 bg-(--solid)">
      <div className="flex size-full items-center justify-center overflow-y-auto bg-card">{children}</div>
    </div>
  )
}
