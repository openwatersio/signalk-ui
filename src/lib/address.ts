import { useMemo } from 'react'
import { useLocation, useParams, type Params } from 'react-router'

/** What the router makes of one part of an address. */
const asRouterReads = (part: string) => decodeURIComponent(part).replace(/%2F/g, '/')

/**
 * The names in an address as they were written into it, given what the router read. The router can't tell a `/` in a
 * name from the text `%2F` and gives both as `/`, so `mast%2Fhead` would open the page of `mast/head`. The address
 * itself still has the difference.
 */
export function namesIn(pathname: string, params: Params): Params {
  const parts = pathname.split('/')
  let next = 0
  return Object.fromEntries(
    Object.entries(params).map(([key, read]) => {
      // The rest of an address isn't one name.
      if (key === '*' || read === undefined) return [key, read]
      try {
        // Names are in the address in the order the router lists them.
        const at = parts.findIndex((part, index) => index >= next && asRouterReads(part) === read)
        if (at < 0) return [key, read]
        next = at + 1
        return [key, decodeURIComponent(parts[at]!)]
      } catch {
        // An address that can't be decoded is left as the router has it.
        return [key, read]
      }
    })
  )
}

/** `useParams` for a page whose address holds a name someone typed, which can have anything in it. */
export function useNames() {
  const params = useParams()
  const { pathname } = useLocation()
  return useMemo(() => namesIn(pathname, params), [pathname, params])
}
