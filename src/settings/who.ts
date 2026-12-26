import { useBoatName } from '@/home/Header'
import { useLogin } from '@/server/queries'

/** What the boat goes by in Settings. */
export const useServerName = () => useBoatName() ?? 'Signal K'

/** Who is signed in, said the same way wherever it is said. */
export function useWho() {
  const { data: login } = useLogin()
  if (!login?.authenticationRequired) return 'Security is disabled, so nobody signs in'
  return login.status === 'loggedIn' ? `Signed in as ${login.username}` : 'Not signed in'
}
