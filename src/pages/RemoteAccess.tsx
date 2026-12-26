import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Field } from '@/components/Field'
import { Spinner } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { remoteAnswer, remoteLogin, useRequestRemoteAccess, useSaveConnection } from '@/server/queries'
import type { Connection } from '@/server/types'
import { toForm, type ConnectionForm } from '@/settings/connections'
import { readAsked, remoteOf, saveAsked, tokenOf, type RemoteRequest, type Remote } from '@/settings/remoteAccess'
import { permissionTitle } from '@/settings/security'

interface RemoteAccessProps {
  connection: Connection
  /** What is in the form, which can have another address by now. */
  form: ConnectionForm
  onToken: (token: string | undefined) => void
}

/** What another Signal K server lets this one do, and a way to ask it for that. */
export function RemoteAccess({ connection, form, onToken }: RemoteAccessProps) {
  // Only the saved address is asked, so a token never goes to one that is half typed.
  const saved = remoteOf(toForm(connection))
  const remote = isSame(saved, remoteOf(form)) ? saved : undefined
  const [asked, setAsked] = useState(() => saved && readAsked(saved))
  const ask = useRequestRemoteAccess()
  const keep = (to: Remote, next?: RemoteRequest) => {
    saveAsked(to, next)
    setAsked(next)
  }
  if (saved && asked)
    return <Waiting connection={connection} remote={saved} asked={asked} onToken={onToken} onOver={() => keep(saved)} />
  const token = form.token as string | undefined
  const request = (to: Remote) =>
    ask.mutate(
      { remote: to, name: connection.id },
      {
        onSuccess: (next) => keep(to, next),
        onError: (problem) => toast.error('Couldn’t request access', { description: problem.message || undefined })
      }
    )
  return (
    <TokenCard remote={remote} token={token} isSaved={!!token && token === tokenOf(connection)} onToken={onToken}>
      <Button className="w-full" disabled={!remote || ask.isPending} onClick={() => remote && request(remote)}>
        {ask.isPending && <Spinner className="text-current" />} Request access
      </Button>
    </TokenCard>
  )
}

const isSame = (a?: Remote, b?: Remote) =>
  a?.host === b?.host &&
  String(a?.port) === String(b?.port) &&
  a?.useTLS === b?.useTLS &&
  !!a?.selfsignedcert === !!b?.selfsignedcert

interface TokenCardProps {
  remote?: Remote
  token?: string
  isSaved: boolean
  onToken: (token: string | undefined) => void
  /** The way to ask for one, while there is none that works. */
  children: ReactNode
}

function TokenCard({ remote, token, isSaved, onToken, children }: TokenCardProps) {
  const { data: login } = useQuery({ ...remoteLogin(remote, token), enabled: !!remote && isSaved })
  const known = isSaved ? login : undefined
  const isRefused = !!known?.connected && !known.success
  return (
    <Card className="mb-6">
      {known?.userLevel && <Row title="Permission" end={permissionTitle(known.userLevel)} />}
      <Field label="Authentication token">
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="off"
            value={token ?? ''}
            onChange={(event) => onToken(event.target.value.trim() || undefined)}
          />
        )}
      </Field>
      {(!token || isRefused) && <div className="px-4 pt-1 pb-4">{children}</div>}
    </Card>
  )
}

interface WaitingProps {
  connection: Connection
  remote: Remote
  asked: RemoteRequest
  onToken: (token: string) => void
  onOver: () => void
}

function Waiting({ connection, remote, asked, onToken, onOver }: WaitingProps) {
  const { data: answer } = useQuery(remoteAnswer(remote, asked))
  const { mutate: save } = useSaveConnection()
  const finish = () => {
    if (!answer || answer.is === 'pending') return
    onOver()
    if (answer.is !== 'approved')
      return void toast.error(answer.is === 'denied' ? 'Your request was denied' : 'Your request expired')
    onToken(answer.token)
    save(
      { ...connection, options: { ...connection.options, token: answer.token }, originalId: connection.id },
      { onError: (problem) => toast.error('Couldn’t save', { description: problem.message }) }
    )
  }
  const latest = useRef(finish)
  useEffect(() => {
    latest.current = finish
  })
  useEffect(() => latest.current(), [answer])
  return (
    <Card className="mb-6">
      <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">
        <div role="status" className="flex min-w-0 flex-1 items-center gap-3 text-muted-foreground">
          <Spinner /> Waiting for approval
        </div>
        <Button variant="link" onClick={onOver}>
          Cancel
        </Button>
      </div>
    </Card>
  )
}
