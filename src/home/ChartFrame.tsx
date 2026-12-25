import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ButtonLink } from '@/components/ButtonLink'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { useConnectionState } from '@/server/connection'
import { useIsAdmin } from '@/server/queries'
import { AppFrame } from './AppFrame'
import type { App } from './model'

// A chart on an old tablet over a boat's Wi-Fi takes a while, and longer than this looks broken.
const PATIENCE_MS = 20_000

/**
 * Whether what loaded is an error in place of the app. The browser says a frame has loaded either way. When the
 * server couldn't be reached the frame holds the browser's own error page, which can't be looked into.
 */
function holdsError(frame: HTMLIFrameElement) {
  if (!frame.contentDocument || !frame.contentWindow) return true
  const [page] = frame.contentWindow.performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  // Browsers that don't tell the status leave it out.
  return (page?.responseStatus ?? 0) >= 400
}

/** The chart in its place on a page, or what happened to it. */
export function ChartFrame({ app }: { app?: App }) {
  return (
    // Opaque, with nothing of what is behind it: in dark colors an app is blended with what it is on.
    <div className="relative isolate size-full overflow-hidden bg-(--solid)">
      {app ? <Running key={app.id} app={app} /> : <Gone />}
    </div>
  )
}

function Running({ app }: { app: App }) {
  const [state, setState] = useState<'loading' | 'slow' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    setState('loading')
    setAttempt((count) => count + 1)
  }
  useEffect(() => {
    if (state !== 'loading') return
    const timer = setTimeout(() => setState('slow'), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [state, attempt])
  // A chart that failed while the boat was out of reach is tried again when it is back.
  const isLost = useConnectionState() === 'lost'
  const wasLost = useRef(isLost)
  useEffect(() => {
    if (wasLost.current && !isLost && (state === 'failed' || state === 'slow')) retry()
    wasLost.current = isLost
  }, [isLost, state])
  return (
    <>
      <AppFrame
        key={attempt}
        app={app}
        onLoad={(event) => setState(holdsError(event.currentTarget) ? 'failed' : 'ready')}
      />
      {state !== 'ready' && (
        <Notice>
          {state === 'loading' ? (
            <Loading label={`Loading ${app.name}`} />
          ) : (
            <Message
              title={state === 'slow' ? `${app.name} is taking a long time` : `${app.name} didn’t load`}
              action={<Button onClick={retry}>Try again</Button>}
            />
          )}
        </Notice>
      )}
    </>
  )
}

function Gone() {
  const isAdmin = useIsAdmin()
  return (
    <Notice>
      <Message title="No chart app" action={isAdmin && <ButtonLink to="/plugins">See plugins</ButtonLink>}>
        Freeboard-SK may have been turned off or uninstalled.
      </Message>
    </Notice>
  )
}

/** What stands in the chart's place while there is none to see. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 bg-(--solid)">
      <div className="flex size-full items-center justify-center overflow-y-auto bg-card">{children}</div>
    </div>
  )
}
