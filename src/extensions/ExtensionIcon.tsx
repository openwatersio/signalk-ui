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
import type { Extension } from './model'

/** Same order as the headings in docs/starter-set.md. */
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

/** The extension's own icon, or its category's when it has none or it won't load. */
export function ExtensionIcon({
  extension,
  size = 44
}: {
  extension: Pick<Extension, 'icon' | 'category'>
  size?: number
}) {
  const [failed, setFailed] = useState<string>()
  const [needsTile, setNeedsTile] = useState(false)
  const box = { width: size, height: size, borderRadius: size * 0.22 }
  if (extension.icon && failed !== extension.icon)
    return (
      <img
        src={extension.icon}
        alt=""
        loading="lazy"
        style={box}
        className={`block flex-none object-cover ${needsTile ? 'bg-white' : ''}`}
        onLoad={(event) => setNeedsTile(isSeeThrough(event))}
        onError={() => setFailed(extension.icon)}
      />
    )
  const Icon = (extension.category !== undefined && CATEGORY_ICONS[extension.category]) || Puzzle
  return (
    <span style={box} className="flex flex-none items-center justify-center bg-muted text-muted-foreground">
      <Icon style={{ width: size / 2, height: size / 2 }} strokeWidth={1.75} />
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
