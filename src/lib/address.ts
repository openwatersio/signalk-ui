import { useMemo } from 'react'
import { useLocation, useParams, type Params } from 'react-router'

const decoded = (part: string) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/** What the router makes of one part of an address: react-router 8 decodes it and then turns every `%2F` into `/`. */
const asRouterReads = (part: string) => decoded(part).replace(/%2F/g, '/')

/** What it makes of a part when another part of the address can't be decoded: nothing is decoded, and `%2F` is still turned. */
const asUndecoded = (part: string) => part.replace(/%2F/g, '/')

/**
 * The names in an address as they were written into it, given what the router read. The router can't tell a `/` in a
 * name from the text `%2F` and gives both as `/`, so `mast%2Fhead` would open the page of `mast/head`
 * (https://github.com/remix-run/react-router/issues/11293). The address itself still has the difference. This can go
 * once src/lib/address.test.ts passes with `useParams` alone.
 */
export function namesIn(pathname: string, params: Params): Params {
  const parts = pathname.split('/')
  let next = 0
  return Object.fromEntries(
    Object.entries(params).map(([key, read]) => {
      // The rest of an address isn't one name.
      if (key === '*' || read === undefined) return [key, read]
      // Names are in the address in the order the router lists them. It leaves an address it can't decode as it is.
      const at = parts.findIndex(
        (part, index) => index >= next && (asUndecoded(part) === read || asRouterReads(part) === read)
      )
      if (at < 0) return [key, read]
      next = at + 1
      return [key, decoded(parts[at]!)]
    })
  )
}

/** `useParams` for a page whose address holds a name someone typed, which can have anything in it. */
export function useNames() {
  const params = useParams()
  const { pathname } = useLocation()
  return useMemo(() => namesIn(pathname, params), [pathname, params])
}

/**
 * The steps of an address after its first, each as it was written into it. The router's own rest of an address has a
 * `/` for a `%2F`, so a step with a slash in it reads as two (https://github.com/remix-run/react-router/issues/11293).
 * The first step is the router's to match, in any case it likes. A slash at the end adds no step. This can go once
 * src/lib/address.test.ts passes with `useParams()['*']` alone.
 */
export function stepsIn(pathname: string): string[] {
  const steps = pathname.split('/').slice(2)
  if (steps.at(-1) === '') steps.pop()
  return steps.map(decoded)
}
