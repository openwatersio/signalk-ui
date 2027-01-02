import type { ReactNode } from 'react'
import { useBoatData, useNow } from '@/data/useBoatData'
import { status, STATUS_PATHS } from './readings'

const NOTHING: string[] = []

/** The boat's name, or nothing on a server that hasn't been given one. */
export function useBoatName() {
  // The name is in the whole that is read once, so nothing has to be kept current for it.
  const { name } = useBoatData(undefined, NOTHING)
  return typeof name === 'string' && name ? name : undefined
}

/**
 * The top of Home: whose boat this is, what it is doing, and the time. What the boat reports is shown by the
 * widgets under it.
 */
export function Header({ heading }: { /** In place of the boat's name. */ heading?: ReactNode }) {
  const name = useBoatName()
  const { items } = useBoatData(undefined, STATUS_PATHS)
  // The clock shows minutes.
  const now = useNow(10_000)
  const doing = status(items)
  const time = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const date = new Date(now).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <div className="min-w-0 flex-1 px-1">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          {heading ?? (
            <h1 className="text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
              {name ?? 'Home'}
            </h1>
          )}
          {/* A phone has no room for the large clock, so the time joins what the boat is doing. */}
          <p data-on-photo className="mt-1 text-sm text-muted-foreground">
            {doing}
            <span className="@2xl:hidden">
              {doing && ' · '}
              {time}
            </span>
          </p>
        </div>
        <div data-on-photo className="hidden flex-none text-right @2xl:block">
          <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{time}</p>
          <p className="mt-1 text-sm whitespace-nowrap text-muted-foreground">{date}</p>
        </div>
      </div>
    </div>
  )
}
