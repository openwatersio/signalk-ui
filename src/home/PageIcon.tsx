import { useState } from 'react'
import {
  Anchor,
  BatteryMedium,
  Cloud,
  Cog,
  Compass,
  Droplet,
  Fish,
  Gauge,
  House,
  LayoutDashboard,
  Lightbulb,
  Map,
  Sailboat,
  Star,
  Thermometer,
  Wind,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { LayoutPage } from './model'

/** The icons a dashboard can have, by the name saved with it. */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  home: House,
  sailboat: Sailboat,
  wind: Wind,
  compass: Compass,
  map: Map,
  anchor: Anchor,
  gauge: Gauge,
  battery: BatteryMedium,
  droplet: Droplet,
  engine: Cog,
  thermometer: Thermometer,
  cloud: Cloud,
  lightbulb: Lightbulb,
  fish: Fish,
  wrench: Wrench,
  star: Star
}

/** What each icon is called where it is chosen. */
const ICON_NAMES: Record<string, string> = {
  home: 'House',
  sailboat: 'Sailboat',
  wind: 'Wind',
  compass: 'Compass',
  map: 'Map',
  anchor: 'Anchor',
  gauge: 'Gauge',
  battery: 'Battery',
  droplet: 'Drop',
  engine: 'Engine',
  thermometer: 'Thermometer',
  cloud: 'Cloud',
  lightbulb: 'Light',
  fish: 'Fish',
  wrench: 'Wrench',
  star: 'Star'
}

/**
 * The name of the icon saved with a dashboard, if it is one this version has. The one everybody
 * starts with has a house until it is given another, wherever it is moved. It has no id before it is first changed.
 */
export const iconOf = (page?: { id?: unknown; icon?: unknown }, index?: number) =>
  typeof page?.icon === 'string' && Object.hasOwn(PAGE_ICONS, page.icon)
    ? page.icon
    : page?.id === 'home' || (index === 0 && !page?.id)
      ? 'home'
      : undefined

/** A dashboard's icon, or a plain one. `index` is its place among the dashboards, where it has one. */
export function PageIcon({
  page,
  index,
  className
}: {
  page?: { id?: unknown; icon?: unknown }
  index?: number
  className?: string
}) {
  const Icon = PAGE_ICONS[iconOf(page, index) ?? ''] ?? LayoutDashboard
  return <Icon aria-hidden className={className} />
}

/** A dashboard's icon as a button that opens the icons to choose from. */
export function IconChoice({
  page,
  index,
  onChange
}: {
  page: LayoutPage
  index: number
  /** With nothing, back to the one it has by default. */
  onChange: (icon?: string) => void
}) {
  const [isChoosing, setIsChoosing] = useState(false)
  const icon = iconOf(page, index)
  return (
    <Popover open={isChoosing} onOpenChange={setIsChoosing}>
      <PopoverTrigger
        aria-label={icon ? `Icon: ${ICON_NAMES[icon]}` : 'Choose an icon'}
        className="flex size-10 flex-none items-center justify-center rounded-xl bg-muted outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <PageIcon page={page} index={index} className="size-6" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Icon" className="w-80 p-3">
        <div className="grid grid-cols-6 gap-1.5">
          {Object.entries(PAGE_ICONS).map(([key, Icon]) => (
            <button
              key={key}
              type="button"
              aria-label={ICON_NAMES[key]}
              aria-pressed={icon === key}
              // Touching the chosen one again leaves the dashboard without one of its own.
              onClick={() => {
                onChange(icon === key ? undefined : key)
                setIsChoosing(false)
              }}
              className="flex aspect-square items-center justify-center rounded-lg bg-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              <Icon className="size-5" />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
