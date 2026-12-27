import { Info, OctagonAlert, Siren, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { UrgentLevel } from './model'

/** Each level has its own shape as well as a color, so they can be told apart at night and without color. */
export const LEVEL_ICONS: Record<UrgentLevel, LucideIcon> = {
  alert: Info,
  warn: TriangleAlert,
  alarm: OctagonAlert,
  emergency: Siren
}
