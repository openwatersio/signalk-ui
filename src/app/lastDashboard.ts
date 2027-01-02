import type { Location } from 'react-router'

let last: { to: string; state?: unknown } = { to: '/' }

/** The dashboard that was last open, which Back leads to on a phone from a page of its own. */
export const lastDashboard = () => last

export const rememberDashboard = ({ pathname, search, state }: Location) => {
  last = { to: pathname + search, state: state as unknown }
}
