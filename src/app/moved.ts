import type { Location } from 'react-router'

/**
 * Where a page or setting is now, given an address it had in a release. Undefined for any other address. Each entry
 * stays for good, since a bookmark can be any age.
 */
export function movedTo({ pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>) {
  const page = pathname.replace(/^\/addons(?=\/|$)/i, '/plugins')
  const query = /^\/settings\/features\/?$/i.test(pathname)
    ? search.replace(/([?&]setting=)addons_/, '$1plugins_')
    : search
  if (page !== pathname || query !== search) return { pathname: page, search: query, hash }
}
