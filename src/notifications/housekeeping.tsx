import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RestartNeeded, useNeedsRestart } from '@/app/Restart'
import type { Addon } from '@/addons/model'
import { listNames } from '@/addons/AddonList'
import { useHistoryProviders } from '@/addons/useHistoryProviders'
import { useUpdates } from '@/addons/useUpdates'
import { Row } from '@/components/Card'
import { requestTitle } from '@/pages/AccessRequestsPage'
import { queries, useLogin } from '@/server/queries'
import { VERSION_ADDRESS } from '@/settings/pages'
import type { AccessRequest } from '@/server/types'

interface Housekeeping {
  id: string
  content: ReactNode
}

/**
 * What an admin has to deal with in Signal K itself, each leading to the page where it is dealt with. Add new kinds
 * here, and the bell and the page pick them up. Only an admin can ask the server for these.
 */
export function useHousekeeping(): Housekeeping[] {
  const needsRestart = useNeedsRestart()
  const { available } = useUpdates()
  const requests = useAccessRequests()
  const history = useHistoryProviders()
  const items: Housekeeping[] = []
  if (requests.length) items.push({ id: 'access', content: <AccessRequested requests={requests} /> })
  if (needsRestart)
    items.push({
      id: 'restart',
      content: (
        <div className="flex min-h-14 items-center gap-4 px-4 py-2.5 not-last:border-b">
          <RestartNeeded />
        </div>
      )
    })
  const serverUpdate = useQuery(queries.store).data?.serverUpdate
  if (serverUpdate)
    items.push({
      id: 'server',
      content: <Row to={VERSION_ADDRESS} title="Signal K has an update" line={`Version ${serverUpdate}`} />
    })
  if (available.length) items.push({ id: 'updates', content: <UpdatesAvailable addons={available} /> })
  // One that was uninstalled isn't coming back, so there is nothing to wait for.
  if (history.missing?.isInstalled)
    items.push({
      id: 'history',
      content: (
        <Row
          to="/settings/history"
          title={`${history.missing.name} isn’t keeping history`}
          line={history.inUse ? `${history.inUse.name} is answering for now` : 'Nothing else can answer'}
        />
      )
    })
  return items
}

/** Only there with security on. */
function useAccessRequests() {
  const isOn = !!useLogin().data?.authenticationRequired
  return useQuery({ ...queries.accessRequests, enabled: isOn }).data ?? []
}

function AccessRequested({ requests }: { requests: AccessRequest[] }) {
  const count = requests.length
  return (
    <Row
      to="/settings/access-requests"
      title={count === 1 ? 'Someone is asking for access' : `${count} are asking for access`}
      line={new Intl.ListFormat('en').format(requests.map(requestTitle))}
    />
  )
}

function UpdatesAvailable({ addons }: { addons: Addon[] }) {
  const count = addons.length
  return (
    <Row
      to="/addons/updates"
      title={count === 1 ? '1 add-on has an update' : `${count} add-ons have updates`}
      line={listNames(addons)}
    />
  )
}
