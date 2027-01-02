import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Field } from '@/components/Field'
import { Spinner } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { remoteAnswer, remoteLogin, useRequestRemoteAccess, useSaveToken } from '@/server/queries'
import type { Connection } from '@/server/types'
import { toForm, type ConnectionForm } from '@/settings/connections'
import {
  addressOf,
  readAsked,
  remoteOf,
  saveAsked,
  tokenOf,
  type Answer,
  type Remote,
  type RemoteRequest
} from '@/settings/remoteAccess'
import { permissionTitle } from '@/settings/security'

interface RemoteAccessProps {
  connection: Connection
  /** What is in the form, which can have another address by now. */
  form: ConnectionForm
  /**
   * A token that was approved while the form had the address of another server. It waits for the form to come back, and
   * is the page's because this goes while the form has another way of connecting.
   */
  givenRef: RefObject<string | undefined>
  onToken: (token: string | undefined) => void
}

/** What another Signal K server lets this one do, and a way to ask it for that. */
export function RemoteAccess(props: RemoteAccessProps) {
  // Only the saved address is asked, so a token never goes to one that is half typed.
  const saved = remoteOf(toForm(props.connection))
  // A request belongs to the server that got it.
  return <Access key={saved && addressOf(saved)} saved={saved} {...props} />
}

function Access({ connection, form, givenRef, onToken, saved }: RemoteAccessProps & { saved?: Remote }) {
  const remote = isSame(saved, remoteOf(form)) ? saved : undefined
  const [asked, setAsked] = useState(() => saved && readAsked(connection.id, saved))
  const ask = useRequestRemoteAccess()
  const save = useSaveToken()
  const there = remoteOf(form)
  const isThere = !!saved && !!there && addressOf(saved) === addressOf(there)
  useEffect(() => {
    // Another admin can have changed it meanwhile.
    if (!givenRef.current || !isThere || givenRef.current !== tokenOf(connection)) return
    onToken(givenRef.current)
    givenRef.current = undefined
  })
  if (saved && asked) {
    const stop = () => {
      saveAsked(connection.id, saved)
      setAsked(undefined)
    }
    const finish = (answer: Answer) => {
      if (answer.is === 'pending' || save.isPending) return
      if (answer.is !== 'approved') {
        stop()
        return void toast.error(answer.is === 'denied' ? 'Your request was denied' : 'Your request expired')
      }
      const { token } = answer
      save.mutate(
        { id: connection.id, remote: saved, token },
        {
          onSuccess: () => {
            givenRef.current = token
            stop()
          },
          // It is tried again with the next answer.
          onError: (problem) => toast.error('Couldn’t save', { id: 'remote-token', description: problem.message })
        }
      )
    }
    return <Waiting remote={saved} asked={asked} onAnswer={finish} onCancel={stop} />
  }
  const token = form.token as string | undefined
  const enter = (entered: string | undefined) => {
    givenRef.current = undefined
    onToken(entered)
  }
  const request = (to: Remote) =>
    ask.mutate(
      { remote: to, name: connection.id },
      {
        onSuccess: setAsked,
        onError: (problem) => toast.error('Couldn’t request access', { description: problem.message || undefined })
      }
    )
  return (
    <TokenCard remote={remote} token={token} isSaved={!!token && token === tokenOf(connection)} onToken={enter}>
      <Button className="w-full" disabled={!remote || ask.isPending} onClick={() => remote && request(remote)}>
        {ask.isPending && <Spinner className="text-current" />} Request access
      </Button>
    </TokenCard>
  )
}

const isSame = (a?: Remote, b?: Remote) =>
  (a && addressOf(a)) === (b && addressOf(b)) && !!a?.selfsignedcert === !!b?.selfsignedcert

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
  remote: Remote
  asked: RemoteRequest
  onAnswer: (answer: Answer) => void
  onCancel: () => void
}

function Waiting({ remote, asked, onAnswer, onCancel }: WaitingProps) {
  const { data: answer, dataUpdatedAt } = useQuery(remoteAnswer(remote, asked))
  const latest = useRef(onAnswer)
  useEffect(() => {
    latest.current = onAnswer
  })
  useEffect(() => {
    if (answer) latest.current(answer)
  }, [answer, dataUpdatedAt])
  return (
    <Card className="mb-6">
      <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">
        <div role="status" className="flex min-w-0 flex-1 items-center gap-3 text-muted-foreground">
          <Spinner /> Waiting for approval
        </div>
        <Button variant="link" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  )
}
