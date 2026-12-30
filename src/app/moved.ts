import type { Location } from 'react-router'
import { BOAT_ADDRESS, RESTART, VERSION } from '@/settings/pages'

/**
 * Where a page or setting is now, given an address it had in a release. Undefined for any other address. Each entry
 * stays for good, since a bookmark can be any age.
 */
export function movedTo({ pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>) {
  // The version's row is on the boat's page.
  if (/^\/settings\/?$/i.test(pathname) && new URLSearchParams(search).get('setting') === VERSION)
    return { pathname: BOAT_ADDRESS, search, hash }
  // Restarting is in the menu of Settings, which no address opens. A search shows its button.
  if (/^\/settings\/server\/?$/i.test(pathname) && new URLSearchParams(search).get('setting') === RESTART)
    return { pathname: '/settings', search: `?q=${RESTART}`, hash }
  // Its settings are on the first page of Settings.
  if (/^\/preferences\/?$/i.test(pathname)) return { pathname: '/settings', search: '', hash }
  const page = pathname.replace(/^\/addons(?=\/|$)/i, '/plugins')
  const query = /^\/settings\/features\/?$/i.test(pathname)
    ? search.replace(/([?&]setting=)addons_/, '$1plugins_')
    : search
  if (page !== pathname || query !== search) return { pathname: page, search: query, hash }
}
