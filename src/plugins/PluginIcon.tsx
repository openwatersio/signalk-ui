import { useState, type SyntheticEvent } from 'react'
import {
  Anchor,
  BatteryCharging,
  BellRing,
  Cable,
  CloudSun,
  Gauge,
  Map,
  NotebookText,
  Puzzle,
  Radar,
  Sailboat,
  type LucideIcon
} from 'lucide-react'
import type { Plugin } from './model'

/** Same order as the headings in starter-set.md. */
export const CATEGORY_ICONS: LucideIcon[] = [
  Map,
  Anchor,
  Radar,
  CloudSun,
  Gauge,
  Sailboat,
  BatteryCharging,
  NotebookText,
  BellRing,
  Cable
]

interface PluginIconProps {
  plugin: Pick<Plugin, 'icon' | 'category'>
  /** In pixels, or any length CSS knows. */
  size?: number | string
}

/** The plugin's own icon, or its category's when it has none or it won't load. */
export function PluginIcon({ plugin, size = 44 }: PluginIconProps) {
  const [failed, setFailed] = useState<string>()
  const [needsTile, setNeedsTile] = useState(false)
  const box = { width: size, height: size, borderRadius: '22%' }
  if (plugin.icon && failed !== plugin.icon)
    return (
      <img
        src={plugin.icon}
        alt=""
        loading="lazy"
        style={box}
        className={`block flex-none object-cover ${needsTile ? 'bg-white' : ''}`}
        onLoad={(event) => setNeedsTile(isSeeThrough(event))}
        onError={() => setFailed(plugin.icon)}
      />
    )
  const Icon = (plugin.category !== undefined && CATEGORY_ICONS[plugin.category]) || Puzzle
  return (
    <span style={box} className="flex flex-none items-center justify-center bg-muted text-muted-foreground">
      <Icon style={{ width: '50%', height: '50%' }} strokeWidth={1.75} />
    </span>
  )
}

const SAMPLE = 16
/** A logo drawn for a white page disappears on a dark one, so it gets a white tile. Rounded corners alone don't count. */
function isSeeThrough({ currentTarget: image }: SyntheticEvent<HTMLImageElement>) {
  const context = Object.assign(document.createElement('canvas'), { width: SAMPLE, height: SAMPLE }).getContext('2d')
  if (!context) return false
  try {
    context.drawImage(image, 0, 0, SAMPLE, SAMPLE)
    const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE)
    let opacity = 0
    for (let i = 3; i < data.length; i += 4) opacity += data[i]!
    return opacity / (255 * SAMPLE * SAMPLE) < 0.88
  } catch {
    // Pictures from other sites can't be inspected.
    return false
  }
}
