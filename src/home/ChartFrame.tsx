import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ButtonLink } from '@/components/ButtonLink'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { useConnectionState } from '@/server/connection'
import { request, ServerError } from '@/server/http'
import { useIsAdmin } from '@/server/queries'
import { AppFrame } from './AppFrame'
import type { App } from './model'

// A chart on an old tablet over a boat's Wi-Fi takes a while, and longer than this looks broken.
const PATIENCE_MS = 20_000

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
  // A frame says it has loaded when the server answered with an error, and Safari's says nothing when there was no answer,
  // so the server is asked for the page as well.
  useEffect(() => {
    const asking = new AbortController()
    request(app.open, { method: 'HEAD', signal: asking.signal }).catch((error: unknown) => {
      if (asking.signal.aborted) return
      const isAnswer = error instanceof ServerError && error.status > 0
      // Without an answer to this, a chart that is there stays.
      setState((now) => (now === 'ready' && !isAnswer ? now : 'failed'))
    })
    return () => asking.abort()
  }, [app.open, attempt])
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
        onLoad={(event) => {
          // The browser's own error page can't be looked into. Nor can another site the chart leads to later, which is no
          // error, so only the first page counts.
          const next = event.currentTarget.contentDocument ? 'ready' : 'failed'
          setState((now) => (now === 'loading' || now === 'slow' ? next : now))
        }}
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
