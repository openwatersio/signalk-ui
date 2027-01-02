import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, MonitorSmartphone, UserPlus, X } from 'lucide-react'
import { useLocation } from 'react-router'
import { toast } from 'sonner'
import { Choice, Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { queries, useAnswerRequest, useLogin } from '@/server/queries'
import type { AccessRequest, Permission } from '@/server/types'
import { EXPIRATIONS, PERMISSIONS, permissionTitle } from '@/settings/security'

/** Said in full, so the chosen one makes sense without its label. */
const EXPIRES = EXPIRATIONS.map((e): [string, string] => [
  e.const,
  e.const === 'NEVER' ? 'Never expires' : `Expires ${e.title.toLowerCase()}`
])

/** Whether approving it makes an account. Signal K makes a device of anything with a `clientId`, whatever else it says. */
export function isPerson(r: AccessRequest) {
  const asked = r.clientRequest?.accessRequest
  return !asked?.clientId && !!asked?.userId
}

/** Who or what is asking. A device can describe itself with anything, and the server passes it on unchecked. */
function requesterName(r: AccessRequest) {
  const said: unknown = r.accessDescription
  return (!isPerson(r) && typeof said === 'string' && said.trim()) || r.accessIdentifier
}

/** What a request is for, in a few words. */
export const requestTitle = (r: AccessRequest) => `${requesterName(r)} wants ${isPerson(r) ? 'an account' : 'access'}`

/** Everyone and everything asking for access. Only an admin can ask the server, and only with security on. */
export function useAccessRequests() {
  const isOn = !!useLogin().data?.authenticationRequired
  const { data, error, isLoading, refetch } = useQuery({
    ...queries.accessRequests,
    enabled: isOn,
    // Signal K drops one after an hour, and doesn't say so.
    refetchInterval: 5 * 60_000
  })
  // Told apart from having none, since nowhere else shows them.
  const failed = isOn && !data && error ? { why: error.message, retry: refetch } : undefined
  return { requests: data ?? [], isLoading, failed, isKnown: !isOn || !!data }
}

/** One request in the list: who is asking, what to allow, and the answer. */
export function AccessRequestRow({ request: r }: { request: AccessRequest }) {
  const answer = useAnswerRequest()
  const card = useRef<HTMLDivElement>(null)
  // Its toast leads here, and there can be a lot above it.
  const isAskedFor = (useLocation().state as { request?: string } | null)?.request === r.accessIdentifier
  useEffect(() => {
    if (isAskedFor) card.current?.scrollIntoView({ block: 'center' })
  }, [isAskedFor])
  const [permissions, setPermissions] = useState<Permission>(r.permissions ?? 'readonly')
  const [expiration, setExpiration] = useState('NEVER')
  // Awaited, because the callbacks of mutate are dropped once the card is gone, and answering removes it.
  const reply = async (approve: boolean) => {
    const { requestId, accessIdentifier } = r
    try {
      await answer.mutateAsync({ asked: { requestId, accessIdentifier }, approve, permissions, expiration })
    } catch (problem) {
      toast.error('Couldn’t answer it', { description: (problem as Error).message })
    }
  }
  const when = r.date && new Date(r.date).toLocaleTimeString(undefined, { timeStyle: 'short' })
  const Icon = isPerson(r) ? UserPlus : MonitorSmartphone
  return (
    <div ref={card} role="group" aria-label={requestTitle(r)} className="py-2">
      <div className="flex items-center gap-3 px-4 py-2">
        <Icon className="size-6 flex-none text-primary" />
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-medium break-words">{requestTitle(r)}</p>
          <p className="text-sm leading-snug text-muted-foreground">
            {[
              r.requestedPermissions && r.permissions && `Asked for ${permissionTitle(r.permissions).toLowerCase()}`,
              when
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {/* Lines up with the text above, past the icon. */}
      <div className="pl-9">
        <Field label="Permission" hint={PERMISSIONS.find((p) => p.value === permissions)?.line}>
          {(id) => (
            <Choice
              id={id}
              value={permissions}
              options={PERMISSIONS.map((p) => [p.value, p.title])}
              onChange={(value) => setPermissions(value as Permission)}
            />
          )}
        </Field>
        {!isPerson(r) && (
          <Field label="Expiration">
            {(id) => <Choice id={id} value={expiration} options={EXPIRES} onChange={setExpiration} />}
          </Field>
        )}
        <div className="flex flex-col gap-3 px-4 py-2.5 @xl:flex-row @xl:items-center @xl:gap-6">
          <p className="min-w-0 flex-1 text-sm break-words text-muted-foreground">
            {[r.ip && `From ${r.ip.replace(/^::ffff:/, '')}`, !isPerson(r) && r.accessIdentifier]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="flex gap-2 *:flex-1 @xl:w-72 @xl:flex-none">
            <Button variant="outline" disabled={answer.isPending} onClick={() => void reply(false)}>
              <X className="size-5" /> Deny
            </Button>
            <Button variant="secondary" disabled={answer.isPending} onClick={() => void reply(true)}>
              <Check className="size-5" /> Approve
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
