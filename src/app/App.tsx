import { useEffect, useLayoutEffect, useState } from 'react'
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { createHashRouter, Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Loading, Message } from '@/components/Message'
import { AddPage, AllPage, CategoryPage } from '@/pages/AddPage'
import { AboutPage } from '@/pages/AboutPage'
import { AppPage } from '@/pages/AppPage'
import { HomePage } from '@/pages/HomePage'
import { PluginPage } from '@/pages/PluginPage'
import { PluginsPage } from '@/pages/PluginsPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { LogPage } from '@/pages/LogPage'
import { ReadmePage } from '@/pages/ReadmePage'
import { VersionsPage } from '@/pages/VersionsPage'
import { ChangesPage } from '@/pages/ChangesPage'
import { ChecksPage } from '@/pages/ChecksPage'
import { AntennasPage } from '@/pages/AntennasPage'
import { BoatPage } from '@/pages/BoatPage'
import { ServerPage } from '@/pages/ServerPage'
import { BackgroundPage } from '@/pages/BackgroundPage'
import { PhotosPage } from '@/pages/PhotosPage'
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
import { PresetPage } from '@/pages/PresetPage'
import { UnitsSettingsPage } from '@/pages/UnitsSettingsPage'
import { SourcePage } from '@/pages/SourcePage'
import { ConnectionPage, ConnectionsPage } from '@/pages/ConnectionsPage'
import { DataPage } from '@/pages/DataPage'
import { NewUserPage, UserPage, UsersPage } from '@/pages/UsersPage'
import { UpdatesPage } from '@/pages/UpdatesPage'
import { FailingPlugins } from '@/plugins/FailingPlugins'
import { Toasts } from '@/notifications/Toasts'
import { sounder } from '@/notifications/sounder'
import { CoveredContext } from '@/notifications/covered'
import { connection } from '@/server/connection'
import { NOT_AN_ANSWER, ServerError } from '@/server/http'
import { createQueryClient, forgetPerson, queries, useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import { SAVED } from '@/settings/saved'
import { ErrorPage } from './ErrorPage'
import { movedTo } from './moved'
import { isInPhoneApp } from './phoneApp'
import { RestartProvider } from './Restart'
import { Shell } from './Shell'
import { PassingMessages } from './PassingMessages'
import { SignIn, SignInAgain } from './SignIn'
import { SectionMenu, SettingsMenu } from './MoreMenu'

const client = createQueryClient()
// A session can end at any time. Asking who is signed in again brings up the sign-in page. On a boat that lets anyone
// look, the server's newer APIs refuse someone whose session ended as they do anyone without the right, with 403.
const checkSignIn = (error: Error) => {
  if (error instanceof ServerError && (error.status === 401 || error.status === 403))
    void client.invalidateQueries({ queryKey: queries.login.queryKey })
}
// A refusal of that question itself isn't a reason to ask it again.
client.getQueryCache().config.onError = (error, query) => {
  if (query.queryKey[0] !== queries.login.queryKey[0]) checkSignIn(error)
}
client.getMutationCache().config.onError = (error) => {
  checkSignIn(error)
  // Signal K may have done what was asked, and something in between answered in its place. Not waited for, so that the
  // reason shows at once.
  if (error.message === NOT_AN_ANSWER) void client.invalidateQueries()
}

/** An error on a page, in the frame of one, so it starts where a page does and toasts stay below its title. */
const IN_PAGE = (
  <Page>
    <ErrorPage />
  </Page>
)

// Addresses use # so they work from the server's static files, with no help from a plugin.
// A new address also goes in test/titles.ts, which says what the tab is called there.
export const router = createHashRouter([
  {
    element: <Everywhere />,
    errorElement: <ErrorPage />,
    children: [
      {
        element: <Shell />,
        errorElement: <ErrorPage />,
        children: [
          // An error on a page leaves the menu working.
          // The same page side by side, so React keeps it from one dashboard to another, and with it what runs there and
          // what is being edited.
          { index: true, element: <HomePage />, errorElement: IN_PAGE },
          { path: 'dashboard/:name', element: <HomePage />, errorElement: IN_PAGE },
          { path: 'apps/:id', element: <AppPage />, errorElement: IN_PAGE },
          { path: 'notifications', element: <NotificationsPage />, errorElement: IN_PAGE },
          {
            path: 'plugins',
            element: <AdminsOnly />,
            errorElement: IN_PAGE,
            children: [
              { index: true, element: <PluginsPage /> },
              { path: 'add', element: <AddPage /> },
              { path: 'add/all', element: <AllPage /> },
              { path: 'add/category/:index', element: <CategoryPage /> },
              { path: 'updates', element: <UpdatesPage /> },
              { path: ':id', element: <PluginPage /> },
              { path: ':id/about', element: <AboutPage /> },
              { path: ':id/versions', element: <VersionsPage /> },
              { path: ':id/changes', element: <ChangesPage /> },
              { path: ':id/checks', element: <ChecksPage /> },
              { path: ':id/log', element: <LogPage /> }
            ]
          },
          // One route, so everything in Data is the same page and stays paused while someone moves around it.
          { path: 'data/*', element: <DataPage />, errorElement: IN_PAGE },
          {
            path: 'settings',
            element: (
              <SectionMenu value={<SettingsMenu />}>
                <Outlet />
              </SectionMenu>
            ),
            children: [
              {
                element: <Settings />,
                errorElement: IN_PAGE,
                children: [
                  { index: true, element: <SettingsPage /> },
                  { path: 'server', element: <ServerPage /> },
                  { path: 'photos', element: <PhotosPage /> }
                ]
              },
              {
                element: <AdminsOnly />,
                errorElement: IN_PAGE,
                children: [
                  { path: 'boat', element: <BoatPage /> },
                  { path: 'antennas', element: <AntennasPage /> },
                  { path: 'background', element: <BackgroundPage /> },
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
              }
            ]
          },
          { path: '*', element: <Navigate to="/" replace /> }
        ]
      },
      { path: 'sign-in', element: <SignInPage /> }
    ]
  },
  {
    element: <Alone />,
    errorElement: <ErrorPage />,
    children: [{ element: <AdminsOnly />, children: [{ path: 'plugins/:id/readme', element: <ReadmePage /> }] }]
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

/** Opens a connection for whoever is here, and says when what the last person could see has gone from it. */
function useLiveConnection() {
  const queryClient = useQueryClient()
  const hasEnded = !!useLogin().data?.hasEnded
  const [isTheirs, setIsTheirs] = useState(false)
  // Before the browser draws, so nothing flashes.
  useLayoutEffect(() => {
    const stop = connection.start(queryClient)
    // oxlint-disable-next-line react/set-state-in-effect -- What is drawn has to wait for the connection to start over.
    setIsTheirs(true)
    return stop
  }, [queryClient])
  // The same, so that when someone leaves instead, there is no connection left to open again.
  useLayoutEffect(() => {
    if (hasEnded) return () => connection.reopen()
  }, [hasEnded])
  return isTheirs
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
      <CoveredContext value={!!login.hasEnded}>
        <Session key={`${login.status} ${login.username}`} />
      </CoveredContext>
      {login.hasEnded && <SignInAgain username={login.username} onLeave={leave} />}
    </>
  )
}

function Session() {
  if (!useLiveConnection()) return null
  return (
    <RestartProvider>
      <RouterProvider router={router} />
    </RestartProvider>
  )
}

/** What stands over every page. Signing in is one too, for someone who can already see the boat's alarms. */
function Everywhere() {
  const location = useLocation()
  const moved = movedTo(location)
  return (
    <FailingPlugins>
      {moved ? <Navigate to={moved} state={location.state} replace /> : <Outlet />}
      <Toasts />
      <Sound />
    </FailingPlugins>
  )
}

/** A page without the menu, for a phone app to show in one of its own, which has the toasts and the alarm's sound already. */
function Alone() {
  return isInPhoneApp() ? <Outlet /> : <Everywhere />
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
    <SignIn />
  ) : (
    <Navigate to={from ?? '/'} replace />
  )
}

/** Its first page and the boat's page are for everyone. A search, or one of the boat's settings, in the address is for admins. */
function Settings() {
  const isAdmin = useIsAdmin()
  const params = useSearchParams()[0]
  const { pathname } = useLocation()
  const isBoats = params.has('setting') && !/^\/settings\/?$/i.test(pathname)
  return isAdmin || !(params.has('q') || isBoats) ? <Outlet /> : <AdminsOnly />
}

/** Plugins and the boat's settings are for admins. */
function AdminsOnly() {
  const { data: login } = useLogin()
  const isAdmin = useIsAdmin()
  const signOut = useSignOut()
  const { pathname, search, hash } = useLocation()
  if (isAdmin) return <Outlet />
  if (login?.status !== 'loggedIn') return <Navigate to="/sign-in" state={{ from: pathname + search + hash }} replace />
  return (
    <Page>
      <Message
        isPage
        title="This part is for admins"
        action={<Button onClick={() => signOut.mutate()}>Sign in as someone else</Button>}
      >
        You’re signed in as {login.username}, who can’t change how the boat is set up.
      </Message>
    </Page>
  )
}
