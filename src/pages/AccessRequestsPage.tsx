import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { Loaded, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { queries, useAnswerRequest } from '@/server/queries'
import type { AccessRequest, Permission } from '@/server/types'
import { EXPIRATIONS, PERMISSIONS, permissionTitle } from '@/settings/security'
import { SecurityOn } from './UsersPage'

export const isPerson = (r: AccessRequest) => !!r.clientRequest?.accessRequest?.userId

/** What a request is for, in a few words. */
export const requestTitle = (r: AccessRequest) =>
  isPerson(r) ? `${r.accessIdentifier} wants an account` : r.accessDescription?.trim() || r.accessIdentifier

export function AccessRequestsPage() {
  const requests = useQuery(queries.accessRequests)
  return (
    <Page title="Access requests" back="/settings">
      <SecurityOn>
        <Loaded query={requests} what="the requests">
          {(list) =>
            list.length ? (
              <div className="grid gap-4 @3xl:grid-cols-2">
                {list.map((r) => (
                  <Request key={r.requestId} request={r} />
                ))}
              </div>
            ) : (
              <Message title="Nobody is waiting">
                When a person asks for an account or a device asks for access, it shows up here and in Notifications.
              </Message>
            )
          }
        </Loaded>
      </SecurityOn>
    </Page>
  )
}

function Request({ request: r }: { request: AccessRequest }) {
  const answer = useAnswerRequest()
  // A device that names what it wants gets exactly that.
  const isFixed = !isPerson(r) && r.requestedPermissions && r.permissions
  const [permissions, setPermissions] = useState<Permission>(r.permissions ?? 'readonly')
  const [expiration, setExpiration] = useState('NEVER')
  const reply = (approve: boolean) =>
    answer.mutate(
      { id: r.accessIdentifier, approve, permissions, expiration },
      {
        onSuccess: () => toast.success(approve ? `Let in ${requestTitle(r)}` : 'Turned down'),
        onError: (problem) => toast.error('Couldn’t answer it', { description: problem.message })
      }
    )
  const when = r.date && new Date(r.date).toLocaleTimeString(undefined, { timeStyle: 'short' })
  return (
    <Card role="group" aria-label={requestTitle(r)} className="flex flex-col gap-4 p-4">
      <div className="min-w-0">
        <p className="truncate font-medium">{requestTitle(r)}</p>
        <p className="text-sm text-muted-foreground">
          {[
            isPerson(r) ? 'Person' : r.accessIdentifier,
            r.ip && `from ${r.ip.replace(/^::ffff:/, '')}`,
            when && `at ${when}`
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="grid gap-3 @md:grid-cols-2">
        {isFixed ? (
          <p className="text-sm">
            <span className="text-muted-foreground">Asks for </span>
            {permissionTitle(r.permissions!)}
          </p>
        ) : (
          <Choice
            label="Permission"
            value={permissions}
            items={PERMISSIONS.map((p) => ({ value: p.value, title: p.title }))}
            onChange={(value) => setPermissions(value as Permission)}
          />
        )}
        {!isPerson(r) && (
          <Choice
            label="Access ends"
            value={expiration}
            items={EXPIRATIONS.map((e) => ({ value: e.const, title: e.title }))}
            onChange={setExpiration}
          />
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={answer.isPending} onClick={() => reply(false)}>
          Turn down
        </Button>
        <Button disabled={answer.isPending} onClick={() => reply(true)}>
          Let in
        </Button>
      </div>
    </Card>
  )
}

function Choice({
  label,
  value,
  items,
  onChange
}: {
  label: string
  value: string
  items: { value: string; title: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Select
        items={Object.fromEntries(items.map((i) => [i.value, i.title]))}
        value={value}
        onValueChange={(next) => next && onChange(next)}
      >
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}
