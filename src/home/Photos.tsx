import { useState } from 'react'
import { cn } from 'cn'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { photoSrc, usePhotos, type Photo } from './backgrounds'

/** Ways to narrow the photos down to a kind of scene. */
const KINDS: { label: string; has: (photo: Photo) => boolean }[] = [
  { label: 'All', has: () => true },
  { label: 'Fair', has: (photo) => photo.light === 'day' && (photo.sky === 'clear' || photo.sky === 'cloud') },
  { label: 'Sunrise and sunset', has: (photo) => photo.light === 'golden' || photo.light === 'dawn' },
  { label: 'Night', has: (photo) => photo.light === 'night' || photo.light === 'dusk' },
  { label: 'Foul weather', has: (photo) => photo.sky === 'storm' || photo.sky === 'rain' || photo.sea === 'heavy' },
  { label: 'Fog', has: (photo) => photo.sky === 'fog' },
  { label: 'Tropics', has: (photo) => photo.setting === 'tropical' },
  { label: 'High latitudes', has: (photo) => photo.setting === 'highlatitude' },
  { label: 'Under way', has: (photo) => photo.activity === 'sailing' || photo.activity === 'motoring' },
  { label: 'At anchor', has: (photo) => photo.activity === 'anchored' || photo.activity === 'docked' }
]

// Enough to fill the screen a few times over. Each one shown is a photo the boat fetches and keeps.
const STEP = 48

/** The photos to choose one from, which can be narrowed to a kind of scene. */
export function Photos({
  chosen,
  isDisabled,
  onChoose
}: {
  chosen?: number
  isDisabled: boolean
  onChoose: (id: number) => void
}) {
  const photos = usePhotos() ?? []
  const [kind, setKind] = useState(KINDS[0]!)
  const [shown, setShown] = useState(STEP)
  const matching = photos.filter(kind.has)
  if (!photos.length) return null
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((each) => (
          <button
            key={each.label}
            type="button"
            aria-pressed={each === kind}
            onClick={() => {
              setKind(each)
              setShown(STEP)
            }}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              each === kind ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
            )}
          >
            {each.label}
          </button>
        ))}
      </div>
      <ul aria-label="Photos" className="mt-3 grid grid-cols-2 gap-2 @xl:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-6">
        {matching.slice(0, shown).map((photo) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={`Photo by ${photo.by}`}
              aria-pressed={chosen === photo.id}
              disabled={isDisabled}
              onClick={() => onChoose(photo.id)}
              style={{ backgroundColor: photo.color }}
              className="relative block aspect-[16/10] w-full overflow-hidden rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:ring-3 aria-pressed:ring-primary"
            >
              {/* Without the photo, its color stands in: the boat may be offline and never have fetched it. */}
              <img
                src={photoSrc(photo.id, 'small')}
                alt=""
                loading="lazy"
                className="size-full object-cover"
                onError={(event) => (event.currentTarget.hidden = true)}
              />
              {chosen === photo.id && (
                <span className="absolute right-1.5 bottom-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-4" />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {matching.length > shown && (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setShown(shown + STEP)}>
          Show more
        </Button>
      )}
      <p className="mt-4 px-1 text-sm text-muted-foreground">
        Photos provided by{' '}
        <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="underline underline-offset-3">
          Pexels
        </a>
        .
      </p>
    </>
  )
}
