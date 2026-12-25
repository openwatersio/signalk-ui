import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { ServerError } from '@/server/http'
import { useAccountRequest, useRequestAccount, useSignIn } from '@/server/queries'
import { Entry, Field, Username } from './Entry'

interface Asked {
  id: string
  username: string
  password: string
}

/** Asks for an account, waits here until an admin answers, and then signs them in. */
export function RequestAccount({ onLeave }: { onLeave: () => void }) {
  const [asked, setAsked] = useState<Asked>()
  const [isWaiting, setIsWaiting] = useState(false)
  if (asked && isWaiting)
    return (
      <Waiting
        asked={asked}
        onCancel={() => setIsWaiting(false)}
        onAskAgain={() => {
          setAsked(undefined)
          setIsWaiting(false)
        }}
        onLeave={onLeave}
      />
    )
  return (
    <Ask
      asked={asked}
      onAsked={(next) => {
        setAsked(next)
        setIsWaiting(true)
      }}
      onLeave={onLeave}
    />
  )
}

function whyNot(error: Error) {
  const status = error instanceof ServerError ? error.status : undefined
  if (status === 403) return 'This boat isn’t taking requests for accounts.'
  if (error.message === 'User already exists') return 'Someone already has that username.'
  if (error.message.startsWith('Identifier must not')) return 'A username can’t contain / or \\.'
  return error.message || 'Couldn’t send the request.'
}

interface AskProps {
  /** What they asked for before, which an admin can still answer. */
  asked?: Asked
  onAsked: (asked: Asked) => void
  onLeave: () => void
}

function Ask({ asked, onAsked, onLeave }: AskProps) {
  const send = useRequestAccount()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    // A phone's keyboard adds a space after a word it suggests.
    const username = String(form.get('username')).trim()
    const password = String(form.get('password'))
    // The server can't take a request back, and would list a second one beside it.
    if (asked?.username === username && asked.password === password) return onAsked(asked)
    send.mutate(
      { userId: username, password },
      { onSuccess: ({ requestId: id }) => onAsked({ id, username, password }) }
    )
  }
  return (
    <Entry title="Request an account">
      <Card>
        <form onSubmit={submit} className="space-y-4 p-5">
          <Username defaultValue={asked?.username} pattern=".*\S.*" autoFocus />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            defaultValue={asked?.password}
          />
          {send.isError && (
            <p role="alert" className="text-destructive">
              {whyNot(send.error)}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={send.isPending}>
            {send.isPending && <Spinner className="text-current" />} Request account
          </Button>
        </form>
      </Card>
      <div className="mt-5 text-center">
        <Button variant="link" onClick={onLeave}>
          Sign in
        </Button>
      </div>
    </Entry>
  )
}

interface WaitingProps {
  asked: Asked
  onCancel: () => void
  onAskAgain: () => void
  onLeave: () => void
}

function Waiting({ asked: { id, username, password }, onCancel, onAskAgain, onLeave }: WaitingProps) {
  const { data: answer } = useAccountRequest(id)
  const { mutate: signIn } = useSignIn()
  const latest = useRef(onLeave)
  useEffect(() => {
    latest.current = onLeave
  })
  const isApproved = answer === 'approved'
  useEffect(() => {
    // They have an account by now, so if this fails they can sign in themselves.
    if (isApproved) signIn({ username, password, rememberMe: true }, { onError: () => latest.current() })
  }, [isApproved, signIn, username, password])

  if (answer === 'denied' || answer === 'expired')
    return (
      <Entry title={answer === 'denied' ? 'Your request was denied' : 'Your request expired'}>
        <div className="flex flex-col items-center gap-3">
          <Button className="w-full" onClick={onAskAgain}>
            Ask again
          </Button>
          <Button variant="link" onClick={onLeave}>
            Sign in
          </Button>
        </div>
      </Entry>
    )
  return (
    <Entry title="Waiting for approval">
      <div className="flex flex-col items-center gap-6">
        <div role="status" aria-label="Waiting for approval">
          <Spinner className="size-7" />
        </div>
        {!isApproved && (
          <Button variant="link" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </Entry>
  )
}
