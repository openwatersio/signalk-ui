import { Link } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
import { Loaded, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { appPath, defaultPages, type App } from '@/dashboard/model'
import { useApps } from '@/dashboard/useApps'
import { ExtensionIcon } from '@/extensions/ExtensionIcon'
import { useIsAdmin } from '@/server/queries'

export function DashboardPage() {
  const apps = useApps()
  return (
    <Page title="Dashboard">
      <Loaded query={apps} what="the apps">
        {(found) => (found.length ? <Apps apps={found} /> : <NoApps />)}
      </Loaded>
    </Page>
  )
}

function Apps({ apps }: { apps: App[] }) {
  const appOf = new Map(apps.map((app) => [app.id, app]))
  const [page] = defaultPages(apps)
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-6 pt-2 @2xl:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] @2xl:gap-y-8">
      {page!.items.map(({ id }) => {
        const app = appOf.get(id)
        return (
          app && (
            <li key={id} className="min-w-0">
              <Link
                to={appPath(id)}
                className="group flex flex-col items-center gap-2 rounded-xl py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="rounded-[14px] shadow-sm transition group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
                  <ExtensionIcon extension={app} size={64} />
                </span>
                <span className="line-clamp-2 w-full px-1 text-center text-[13px] leading-tight font-medium break-words">
                  {app.name}
                </span>
              </Link>
            </li>
          )
        )
      })}
    </ul>
  )
}

function NoApps() {
  const isAdmin = useIsAdmin()
  return (
    <Message title="No apps yet" action={isAdmin && <ButtonLink to="/extensions/add">Add an extension</ButtonLink>}>
      {isAdmin
        ? 'Chart plotters, instrument screens and other apps you install show up here.'
        : 'Apps an admin installs on this boat show up here.'}
    </Message>
  )
}
