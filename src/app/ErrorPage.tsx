import { isRouteErrorResponse, useRouteError } from 'react-router'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'

export function ErrorPage() {
  const error = useRouteError()
  const detail = isRouteErrorResponse(error) ? error.statusText : error instanceof Error ? error.message : String(error)
  return (
    <Message
      isPage
      title="Something went wrong on this page"
      action={<Button onClick={() => location.reload()}>Reload</Button>}
    >
      <p className="text-sm break-words">{detail}</p>
      <a className="mt-2 inline-block text-primary" href="/admin/">
        Use the standard admin UI
      </a>
    </Message>
  )
}
