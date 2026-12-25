import { useEffect, useRef } from 'react'
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { createHashRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { Loading, Message } from '@/components/Message'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { AddPage, AllPage, CategoryPage } from '@/pages/AddPage'
import { AboutPage } from '@/pages/AboutPage'
import { AppPage } from '@/pages/AppPage'
import { HomePage } from '@/pages/HomePage'
import { AddonPage } from '@/pages/AddonPage'
import { AddonsPage } from '@/pages/AddonsPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { LogPage } from '@/pages/LogPage'
import { VersionsPage } from '@/pages/VersionsPage'
import { ChangesPage } from '@/pages/ChangesPage'
import { ChecksPage } from '@/pages/ChecksPage'
import { AntennasPage } from '@/pages/AntennasPage'
import { BoatPage } from '@/pages/BoatPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { DevicePage, DevicesPage } from '@/pages/DevicesPage'
import { SecurityPage } from '@/pages/SecurityPage'
import { BackupsPage } from '@/pages/BackupsPage'
import { FeaturesPage } from '@/pages/FeaturesPage'
import { NetworkPage } from '@/pages/NetworkPage'
import { DataLogsPage } from '@/pages/DataLogsPage'
import { DebugPage, ServerLogPage } from '@/pages/ServerLogPage'
import { PriorityPage, TimeoutsPage } from '@/pages/DataPages'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { PreferencesPage } from '@/pages/PreferencesPage'
import { PresetPage } from '@/pages/PresetPage'
import { UnitsSettingsPage } from '@/pages/UnitsSettingsPage'
import { SourcePage } from '@/pages/SourcePage'
import { ConnectionPage, ConnectionsPage } from '@/pages/ConnectionsPage'
import { DataPage } from '@/pages/DataPage'
import { NewUserPage, UserPage, UsersPage } from '@/pages/UsersPage'
import { UpdatesPage } from '@/pages/UpdatesPage'
import { FailingAddons } from '@/addons/FailingAddons'
import { Toasts } from '@/notifications/Toasts'
import { SoundBar } from '@/notifications/SoundBar'
import { sounder } from '@/notifications/sounder'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { createQueryClient, forgetPerson, queries, useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import { SAVED } from '@/settings/saved'
import { ErrorPage } from './ErrorPage'
import { RestartProvider } from './Restart'
import { Shell } from './Shell'
import { PassingMessages } from './PassingMessages'
import { SignIn, SignInAgain } from './SignIn'

const client = createQueryClient()
// A session can end at any time. Asking who is signed in again brings up the sign-in page.
const checkSignIn = (error: Error) => {
  if (error instanceof ServerError && error.status === 401)
    void client.invalidateQueries({ queryKey: queries.login.queryKey })
}
client.getQueryCache().config.onError = checkSignIn
client.getMutationCache().config.onError = checkSignIn

// Addresses use # so they work from the server's static files, with no help from a plugin.
const router = createHashRouter([
  {
    element: <Everywhere />,
    errorElement: <ErrorPage />,
    children: [
      {
        element: <Shell />,
        errorElement: <ErrorPage />,
        children: [
          // An error on a page leaves the menu working.
          { index: true, element: <HomePage />, errorElement: <ErrorPage /> },
          { path: 'apps/:id', element: <AppPage />, errorElement: <ErrorPage /> },
          { path: 'preferences', element: <PreferencesPage />, errorElement: <ErrorPage /> },
          { path: 'notifications', element: <NotificationsPage />, errorElement: <ErrorPage /> },
          {
            path: 'addons',
            element: <AdminsOnly />,
            errorElement: <ErrorPage />,
            children: [
              { index: true, element: <AddonsPage /> },
              { path: 'add', element: <AddPage /> },
              { path: 'add/all', element: <AllPage /> },
              { path: 'add/category/:index', element: <CategoryPage /> },
              { path: 'updates', element: <UpdatesPage /> },
              { path: ':id', element: <AddonPage /> },
              { path: ':id/about', element: <AboutPage /> },
              { path: ':id/versions', element: <VersionsPage /> },
              { path: ':id/changes', element: <ChangesPage /> },
              { path: ':id/checks', element: <ChecksPage /> },
              { path: ':id/log', element: <LogPage /> }
            ]
          },
          // One route, so everything in Data is the same page and stays paused while someone moves around it.
          { path: 'data/*', element: <DataPage />, errorElement: <ErrorPage /> },
          {
            path: 'settings',
            element: <AdminsOnly />,
            errorElement: <ErrorPage />,
            children: [
              { index: true, element: <SettingsPage /> },
              { path: 'boat', element: <BoatPage /> },
              { path: 'antennas', element: <AntennasPage /> },
              { path: 'users', element: <UsersPage /> },
              { path: 'users/new', element: <NewUserPage /> },
              { path: 'users/:id', element: <UserPage /> },
              { path: 'devices', element: <DevicesPage /> },
              { path: 'devices/:id', element: <DevicePage /> },
              { path: 'security', element: <SecurityPage /> },
              { path: 'network', element: <NetworkPage /> },
              { path: 'features', element: <FeaturesPage /> },
              { path: 'server-log', element: <ServerLogPage /> },
              { path: 'server-log/detail', element: <DebugPage /> },
              { path: 'data-logs', element: <DataLogsPage /> },
              { path: 'backups', element: <BackupsPage /> },
              { path: 'priority', element: <PriorityPage /> },
              { path: 'timeouts', element: <TimeoutsPage /> },
              { path: 'connections', element: <ConnectionsPage /> },
              { path: 'connections/new', element: <ConnectionPage /> },
              { path: 'connections/:id', element: <ConnectionPage /> },
              { path: 'connections/:id/devices/:device', element: <SourcePage /> },
              { path: 'history', element: <HistoryPage /> },
              { path: 'units', element: <UnitsSettingsPage /> },
              { path: 'units/:id', element: <PresetPage /> }
            ]
          },
          { path: '*', element: <Navigate to="/" replace /> }
        ]
      },
      { path: 'sign-in', element: <SignInPage /> }
    ]
  }
])

export function App() {
  return (
    <QueryClientProvider client={client}>
      <Reachable />
      <PassingMessages />
    </QueryClientProvider>
  )
}

function LiveConnection() {
  const queryClient = useQueryClient()
  const hasEnded = !!useLogin().data?.hasEnded
  useEffect(() => connection.start(queryClient), [queryClient])
  useEffect(() => {
    if (hasEnded) return () => connection.reopen()
  }, [hasEnded])
  return null
}

/** Gives up what someone's session ended on. It goes to Home, since the page they were on may be for admins. */
async function leave() {
  await router.navigate('/', { state: SAVED })
  // Coming back to Home later has to ask about changes made after this.
  await router.navigate('/', { replace: true })
  await forgetPerson(client)
}

/** Waits to learn who is here, and asks them to sign in when the boat shows nothing to strangers. */
function Reachable() {
  const { data: login, isError, refetch } = useLogin()
  if (!login) {
    if (!isError) return <Loading />
    return (
      <Message title="Can’t reach Signal K" action={<Button onClick={() => void refetch()}>Try again</Button>}>
        Check that it’s running and that you’re on the boat’s network.
      </Message>
    )
  }
  if (login.authenticationRequired && login.status !== 'loggedIn' && !login.readOnlyAccess) return <SignIn />
  return (
    <>
      {/* The server decides what a connection may see when it opens, so a new one follows every change of user. */}
      <Session key={`${login.status} ${login.username}`} />
      {login.hasEnded && <SignInAgain username={login.username} onLeave={leave} />}
    </>
  )
}

function Session() {
  return (
    <>
      <LiveConnection />
      <RestartProvider>
        <RouterProvider router={router} />
      </RestartProvider>
    </>
  )
}

/** What stands over every page. Signing in is one too, for someone who can already see the boat's alarms. */
function Everywhere() {
  return (
    <FailingAddons>
      <Outlet />
      <Toasts />
      <Sound />
    </FailingAddons>
  )
}

/** Sounds for as long as someone who can see the boat has the page open. */
function Sound() {
  useEffect(() => sounder.start(), [])
  return null
}

/** For someone browsing without an account who wants to sign in. */
function SignInPage() {
  const { data: login } = useLogin()
  // Set by a page that needed an admin, so signing in carries on to it.
  const { from } = (useLocation().state ?? {}) as { from?: string }
  return login?.authenticationRequired && login.status !== 'loggedIn' ? (
    <div className="flex h-full flex-col">
      <SignInBars />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <SignIn />
      </div>
    </div>
  ) : (
    <Navigate to={from ?? '/'} replace />
  )
}

/** They can hear the boat's alarms here too, so they can quiet them. */
function SignInBars() {
  const box = useRef<HTMLDivElement>(null)
  usePublishedHeight(box, '--bars')
  return (
    <div
      ref={box}
      className="flex-none has-[button]:pt-[env(safe-area-inset-top)] has-[p]:pt-[env(safe-area-inset-top)]"
    >
      <SoundBar />
    </div>
  )
}

/** Add-ons and Settings are for admins. */
function AdminsOnly() {
  const { data: login } = useLogin()
  const isAdmin = useIsAdmin()
  const signOut = useSignOut()
  const { pathname } = useLocation()
  if (isAdmin) return <Outlet />
  if (login?.status !== 'loggedIn') return <Navigate to="/sign-in" state={{ from: pathname }} replace />
  return (
    <Message
      title="This part is for admins"
      action={<Button onClick={() => signOut.mutate()}>Sign in as someone else</Button>}
    >
      You’re signed in as {login.username}, who can’t change how the boat is set up.
    </Message>
  )
}
