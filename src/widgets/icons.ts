import {
  Anchor,
  BatteryMedium,
  Cloud,
  Cog,
  Compass,
  Droplet,
  Fuel,
  Gauge,
  Plug,
  Sun,
  Thermometer,
  Waves,
  Wind,
  Zap,
  type LucideIcon
} from 'lucide-react'

/** The icons a widget can name. A widget says which, and each host draws its own picture for it. */
export const WIDGET_ICONS: Record<string, LucideIcon> = {
  anchor: Anchor,
  battery: BatteryMedium,
  charger: Plug,
  cloud: Cloud,
  compass: Compass,
  depth: Waves,
  engine: Cog,
  fuel: Fuel,
  gauge: Gauge,
  power: Zap,
  solar: Sun,
  tank: Droplet,
  temperature: Thermometer,
  wind: Wind
}
