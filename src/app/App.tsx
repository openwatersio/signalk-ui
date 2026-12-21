import { useEffect, type ReactNode } from 'react'
import { QueryCache, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { createHashRouter, Navigate, RouterProvider } from 'react-router'
import { Toaster } from 'sonner'
import { Button } from '@/components/ui/button'
import { Loading, Message } from '@/components/Message'
import { AddPage, AllPage, CategoryPage } from '@/pages/AddPage'
import { AboutPage } from '@/pages/AboutPage'
import { ExtensionPage } from '@/pages/ExtensionPage'
import { ExtensionsPage } from '@/pages/ExtensionsPage'
import { LogPage } from '@/pages/LogPage'
import { AntennasPage } from '@/pages/AntennasPage'
import { BoatPage } from '@/pages/BoatPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { AccessRequestsPage } from '@/pages/AccessRequestsPage'
import { DevicePage, DevicesPage } from '@/pages/DevicesPage'
import { SecurityPage } from '@/pages/SecurityPage'
import { BackupsPage } from '@/pages/BackupsPage'
import { DataLogsPage } from '@/pages/DataLogsPage'
import { DebugPage, ServerLogPage } from '@/pages/ServerLogPage'
import { ServerPage } from '@/pages/ServerPage'
import { PriorityPage, TimeoutsPage } from '@/pages/DataPages'
import { SourcePage } from '@/pages/SourcePage'
import { ConnectionPage, ConnectionsPage } from '@/pages/ConnectionsPage'
import { DataPage } from '@/pages/DataPage'
import { NewUserPage, UserPage, UsersPage } from '@/pages/UsersPage'
import { UpdatesPage } from '@/pages/UpdatesPage'
import { connection } from '@/server/connection'
import { ServerError } from '@/server/http'
import { createQueryClient, queries, useLogin, useSignOut } from '@/server/queries'
import { ErrorPage } from './ErrorPage'
import { RestartProvider } from './Restart'
import { Shell } from './Shell'
import { SignIn } from './SignIn'

const client = createQueryClient()
// A session can end at any time. Asking who is signed in again brings up the sign-in page.
client.getQueryCache().config.onError = ((error) => {
  if (error instanceof ServerError && error.status === 401)
    void client.invalidateQueries({ queryKey: queries.login.queryKey })
}) satisfies QueryCache['config']['onError']

// Addresses use # so they work from the server's static files, with no help from a plugin.
const router = createHashRouter([
  {
    element: <Shell />,
    errorElement: <ErrorPage />,
    children: [
      {
        path: 'extensions',
        // An error on a page leaves the menu working.
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <ExtensionsPage /> },
          { path: 'add', element: <AddPage /> },
          { path: 'add/all', element: <AllPage /> },
          { path: 'add/category/:index', element: <CategoryPage /> },
          { path: 'updates', element: <UpdatesPage /> },
          { path: ':id', element: <ExtensionPage /> },
          { path: ':id/about', element: <AboutPage /> },
          { path: ':id/log', element: <LogPage /> }
        ]
      },
      {
        path: 'data',
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <DataPage /> },
          { path: '*', element: <DataPage /> }
        ]
      },
      {
        path: 'settings',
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
          { path: 'access-requests', element: <AccessRequestsPage /> },
          { path: 'security', element: <SecurityPage /> },
          { path: 'server', element: <ServerPage /> },
          { path: 'server/log', element: <ServerLogPage /> },
          { path: 'server/log/detail', element: <DebugPage /> },
          { path: 'server/data-logs', element: <DataLogsPage /> },
          { path: 'server/backups', element: <BackupsPage /> },
          { path: 'priority', element: <PriorityPage /> },
          { path: 'timeouts', element: <TimeoutsPage /> },
          { path: 'connections', element: <ConnectionsPage /> },
          { path: 'connections/new', element: <ConnectionPage /> },
          { path: 'connections/:id', element: <ConnectionPage /> },
          { path: 'connections/:id/devices/:device', element: <SourcePage /> }
        ]
      },
      { path: '*', element: <Navigate to="/extensions" replace /> }
    ]
  }
])

export function App() {
  return (
    <QueryClientProvider client={client}>
      <AdminsOnly>
        <LiveConnection />
        <RestartProvider>
          <RouterProvider router={router} />
        </RestartProvider>
      </AdminsOnly>
      <Toaster
        position="top-center"
        toastOptions={{
          className:
            '!rounded-card !border-border !bg-popover !text-popover-foreground !shadow-lg !text-base !font-sans'
        }}
      />
    </QueryClientProvider>
  )
}

function LiveConnection() {
  const queryClient = useQueryClient()
  useEffect(() => connection.start(queryClient), [queryClient])
  return null
}

/** Extensions is for admins. With security off, everyone is one. */
function AdminsOnly({ children }: { children: ReactNode }) {
  const { data: login, isError, refetch } = useLogin()
  const signOut = useSignOut()
  if (!login) {
    if (!isError) return <Loading />
    return (
      <Message title="Can’t reach Signal K" action={<Button onClick={() => void refetch()}>Try again</Button>}>
        Check that it’s running and that you’re on the boat’s network.
      </Message>
    )
  }
  if (!login.authenticationRequired || login.userLevel === 'admin') return children
  if (login.status !== 'loggedIn') return <SignIn />
  return (
    <Message
      title="This part is for admins"
      action={<Button onClick={() => signOut.mutate()}>Sign in as someone else</Button>}
    >
      You’re signed in as {login.username}, who can’t manage extensions.{' '}
      <a className="text-primary" href="/admin/#/webapps">
        See the boat’s apps
      </a>
    </Message>
  )
}
