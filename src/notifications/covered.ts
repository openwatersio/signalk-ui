import { createContext } from 'react'

/**
 * Whether the page to sign in again is over this one. It comes from what draws that page, because the cache knows that
 * someone has left before the pages that were theirs are gone.
 */
export const CoveredContext = createContext(false)
