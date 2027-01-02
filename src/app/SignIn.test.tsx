import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { createQueryClient, queries } from '@/server/queries'
import { SignIn } from './SignIn'

it('keeps no password or setup code of a first admin that Signal K refused', async () => {
  const login = { status: 'notLoggedIn', authenticationRequired: true, noUsers: true, securitySetupCodeRequired: true }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path.endsWith('/enableSecurity') ? new Response('Enter the setup code', { status: 403 }) : Response.json(login)
    )
  )
  const client = createQueryClient()
  client.setQueryData(queries.login.queryKey, login as never)
  render(
    <QueryClientProvider client={client}>
      <SignIn />
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Username'), 'skipper')
  await user.type(screen.getByLabelText('Password'), 'secret')
  await user.type(screen.getByLabelText('Setup code'), 'wrong')
  await user.click(screen.getByRole('button', { name: 'Create an admin account' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Enter the setup code')
  await waitFor(() => expect(client.getMutationCache().getAll()).toEqual([]))
  vi.unstubAllGlobals()
})
