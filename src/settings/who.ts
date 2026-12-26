import { useQuery } from '@tanstack/react-query'
import { queries, useLogin } from '@/server/queries'

/** What the boat goes by in Settings. Blank until it is known, so no other name shows first. */
export function useServerName() {
  const { data: name, isPending } = useQuery(queries.boatName)
  return isPending ? '\u00a0' : name?.trim() || 'Signal K'
}

/** Who is signed in, said the same way wherever it is said. */
export function useWho() {
  const { data: login } = useLogin()
  if (!login?.authenticationRequired) return 'Security is disabled, so nobody signs in'
  return login.status === 'loggedIn' ? `Signed in as ${login.username}` : 'Not signed in'
}
