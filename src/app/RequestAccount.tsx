import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { ServerError } from '@/server/http'
import { accountRequest, useRequestAccount, useSignIn } from '@/server/queries'
import { Entry, EntryField, Username } from './Entry'

/** What someone asked for. The server can't take it back, so it counts until an admin answers or it expires. */
export interface Asked {
  id: string
  username: string
  password: string
}

interface RequestAccountProps {
  asked?: Asked
  onAsked: (asked?: Asked) => void
  onLeave: () => void
}

/** Asks for an account, waits here until an admin answers, and then signs them in. */
export function RequestAccount({ asked, onAsked, onLeave }: RequestAccountProps) {
  const [isWaiting, setIsWaiting] = useState(false)
  if (asked && isWaiting)
    return (
      <Waiting
        asked={asked}
        onCancel={() => setIsWaiting(false)}
        onAskAgain={() => {
          onAsked(undefined)
          setIsWaiting(false)
        }}
        onLeave={onLeave}
      />
    )
  return (
    <Ask
      asked={asked}
      onAsked={(next) => {
        onAsked(next)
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
  if (error.message.startsWith('Identifier must not')) return 'Choose another username, without / or \\.'
  return error.message || 'Couldn’t send the request.'
}

interface AskProps {
  asked?: Asked
  onAsked: (asked: Asked) => void
  onLeave: () => void
}

function Ask({ asked, onAsked, onLeave }: AskProps) {
  const send = useRequestAccount()
  const [refused, setRefused] = useState<string>()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    // A phone's keyboard adds a space after a word it suggests.
    const username = String(form.get('username')).trim()
    const password = String(form.get('password'))
    send.reset()
    setRefused(undefined)
    const before = asked?.username === username ? asked : undefined
    if (before?.password === password) return onAsked(before)
    // Its page in Users would be the one that adds a user.
    if (username.toLowerCase() === 'new') return setRefused('Choose another username.')
    send.mutate(
      { userId: username, password, before: before?.id },
      { onSuccess: (id) => onAsked({ id, username, password }) }
    )
  }
  return (
    <Entry title="Request an account">
      <Card>
        <form onSubmit={submit} className="space-y-4 p-5">
          <Username defaultValue={asked?.username} pattern=".*\S.*" autoFocus />
          <EntryField
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            defaultValue={asked?.password}
          />
          {(refused || send.isError) && (
            <p role="alert" className="text-destructive">
              {refused ?? whyNot(send.error!)}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={send.isPending}>
            {send.isPending && <Spinner className="text-current" />} Request account
          </Button>
        </form>
      </Card>
      <div className="mt-5 text-center">
        {/* Leaving before the server has answered would lose track of the request. */}
        <Button variant="link" onClick={onLeave} disabled={send.isPending}>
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
  const { data: answer } = useQuery(accountRequest(id))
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
        <Button variant="link" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Entry>
  )
}
