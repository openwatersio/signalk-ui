import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import {
  ArrowUpDown,
  BatteryMedium,
  Cloud,
  Compass,
  Droplet,
  Fuel,
  Gauge,
  MapPin,
  TriangleAlert,
  Waves,
  Wind,
  type LucideIcon
} from 'lucide-react'
import { Link } from 'react-router'
import { useBoatData, useNow } from '@/data/useBoatData'
import { queries } from '@/server/queries'
import { glances, status, type Glance } from './readings'

const ICONS: Record<Glance['key'], LucideIcon> = {
  alert: TriangleAlert,
  position: MapPin,
  speed: Gauge,
  course: Compass,
  wind: Wind,
  depth: Waves,
  battery: BatteryMedium,
  tide: ArrowUpDown,
  weather: Cloud,
  water: Droplet,
  fuel: Fuel
}

/** The boat's name, or nothing on a server that hasn't been given one. */
export function useBoatName() {
  const name = useQuery(queries.selfData).data?.name
  return typeof name === 'string' && name ? name : undefined
}

/**
 * The top of Home: whose boat this is, what it is doing, the time, and a few readings worth a glance. All of it comes
 * from what the boat reports, so a boat that reports little shows little.
 */
export function Header() {
  const name = useBoatName()
  const { items } = useBoatData()
  // The clock shows minutes, and a reading such as the next tide is told against the time.
  const now = useNow(10_000)
  const doing = status(items)
  const time = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const date = new Date(now).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
  const shown = glances(items, now)
  return (
    <div className="min-w-0 flex-1 px-1">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight break-words @2xl:text-3xl">
            {name ?? 'Home'}
          </h1>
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
      {shown.length > 0 && (
        <ul
          aria-label="Now"
          className="mt-5 grid grid-cols-2 gap-2 @lg:grid-cols-3 @2xl:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]"
        >
          {shown.map((glance) => (
            <li key={glance.key} className="min-w-0">
              <Reading glance={glance} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Reading({ glance }: { glance: Glance }) {
  const Icon = ICONS[glance.key]
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className={cn('size-3.5 flex-none', glance.isUrgent && 'text-destructive')} aria-hidden />
        {glance.label}
      </span>
      {glance.key === 'position' ? (
        // Latitude and longitude are one reading in two halves, so neither is set smaller than the other.
        <span className="mt-1 block text-sm leading-[1.35] font-semibold whitespace-nowrap tabular-nums">
          {glance.value}
          <br />
          {glance.detail}
        </span>
      ) : (
        <>
          <span className="mt-0.5 block truncate text-[17px] leading-snug font-semibold tabular-nums">
            {glance.value}
          </span>
          {/* Kept even when empty, so every reading is the same height. */}
          <span className="block h-4 truncate text-xs text-muted-foreground">{glance.detail}</span>
        </>
      )}
    </>
  )
  const frame = 'block h-full rounded-xl bg-card px-3 py-2 shadow-card'
  return glance.path ? (
    <Link
      data-glass
      to={`/data/${glance.path.replaceAll('.', '/')}`}
      className={cn(frame, 'outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50')}
    >
      {body}
    </Link>
  ) : (
    <div data-glass className={frame}>
      {body}
    </div>
  )
}
