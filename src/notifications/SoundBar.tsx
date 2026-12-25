import { useEffect, useState } from 'react'
import { BellOff, Volume2, VolumeX } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { LEVEL_NAMES } from '@/data/meta'
import { useNow } from '@/data/useBoatData'
import { sounder, useSound } from './sounder'

/** Someone who opens the page mostly touches it before this. */
const PATIENCE_MS = 3000

/**
 * What there is to know or do about sound on this device, above every page while it lasts. `isAlone` is for where
 * Notifications can't be opened.
 */
export function SoundBar({ isAlone = false }) {
  const sound = useSound()
  const isBlocked = useIsPast(sound?.is === 'blocked', PATIENCE_MS)
  return (
    // Always there, since a screen reader only says what joins a live region it already knows.
    <div role="status" className="flex-none">
      {sound?.is === 'blocked' && isBlocked && (
        <p className="flex items-center justify-center gap-2 bg-muted px-4 py-2 text-sm">
          <VolumeX className="size-4 flex-none" /> Sound is off until you touch the screen
        </p>
      )}
      {sound?.is === 'sounding' && (
        <div className="flex items-center gap-3 border-b bg-card px-4 py-2 md:px-6">
          <Volume2 className="size-5 flex-none text-destructive" />
          {isAlone ? (
            <p className="min-w-0 flex-1 text-sm leading-snug font-medium">{sounding(sound.level)}</p>
          ) : (
            <Link to="/notifications" className="min-w-0 flex-1 text-sm leading-snug font-medium">
              {sounding(sound.level)}
            </Link>
          )}
          <Button size="sm" variant="outline" className="flex-none" onClick={() => sounder.quietDevice()}>
            Quiet this device
          </Button>
        </div>
      )}
      {sound?.is === 'quiet' && (
        <div className="flex items-center gap-3 border-b bg-card px-4 py-2 md:px-6">
          <BellOff className="size-5 flex-none text-muted-foreground" />
          <p className="min-w-0 flex-1 text-sm leading-snug font-medium">
            Quiet on this device for <Left until={sound.until} />
          </p>
          <Button size="sm" variant="outline" className="flex-none" onClick={() => sounder.soundAgain()}>
            Sound again
          </Button>
        </div>
      )}
    </div>
  )
}

const sounding = (level: keyof typeof LEVEL_NAMES) =>
  `${/^[AEIOU]/.test(LEVEL_NAMES[level]) ? 'An' : 'A'} ${LEVEL_NAMES[level].toLowerCase()} is sounding`

function Left({ until }: { until: number }) {
  return `${Math.max(1, Math.ceil((until - useNow()) / 60_000))} min`
}

/** Whether something has been so for a while. */
function useIsPast(isSo: boolean, ms: number) {
  const [isPast, setIsPast] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsPast(isSo), isSo ? ms : 0)
    return () => clearTimeout(timer)
  }, [isSo, ms])
  return isPast
}
