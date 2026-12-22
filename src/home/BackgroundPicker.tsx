import { useState } from 'react'
import { cn } from 'cn'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { useLook } from '@/app/theme'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { photoSrc, usePhotos, type Photo } from './backgrounds'
import type { Background } from './layout'
import { useLayout } from './useLayout'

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

// Enough to fill the dialog a few times over. Each one shown is a photo the boat fetches and keeps.
const STEP = 48

/**
 * Chooses what is behind Home. A choice takes effect at once and is this person's own, over whatever the boat has for
 * everyone. See docs/home.md for where it is kept.
 */
export function BackgroundPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const photos = usePhotos() ?? []
  const { background, setBackground, saveBackgroundForBoat, isPending } = useLayout()
  const look = useLook()
  const [kind, setKind] = useState(KINDS[0]!)
  const [shown, setShown] = useState(STEP)
  const [isSaving, setIsSaving] = useState(false)

  // The boat's is only a choice of its own when it differs from what everyone gets anyway.
  const hasBoats = background.boat !== undefined && background.boat.kind !== 'auto'
  const showing: Background = background.own ?? background.boat ?? { kind: 'auto' }
  const isBoats = !background.own && hasBoats
  const photoId = !isBoats && showing.kind === 'photo' ? showing.id : undefined
  const matching = photos.filter(kind.has)

  const forEveryone = async () => {
    if (!saveBackgroundForBoat) return
    setIsSaving(true)
    try {
      await saveBackgroundForBoat(showing)
      toast.success('Saved for everyone', { description: 'People who chose their own background keep it.' })
    } catch (error) {
      toast.error('Couldn’t save for everyone', { description: (error as Error).message })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <div className="grid gap-1.5">
          <DialogTitle>Home background</DialogTitle>
          <DialogDescription>
            {look === 'night'
              ? 'The Night colors show no photo, to keep your night vision.'
              : 'What shows behind Home.'}
          </DialogDescription>
        </div>
        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 py-1">
          <div role="radiogroup" aria-label="Background" className="grid gap-2 sm:grid-cols-3">
            {hasBoats && (
              <Choice
                label="The boat’s"
                detail="What an admin chose for everyone."
                isChosen={isBoats}
                disabled={isPending}
                onChoose={() => setBackground(undefined)}
              />
            )}
            <Choice
              label="Automatic"
              detail="A photo to suit the weather, the light and what the boat is doing."
              isChosen={!isBoats && showing.kind === 'auto'}
              disabled={isPending}
              onChoose={() => setBackground({ kind: 'auto' })}
            />
            <Choice
              label="None"
              detail="The plain page."
              isChosen={!isBoats && showing.kind === 'none'}
              disabled={isPending}
              onChoose={() => setBackground({ kind: 'none' })}
            />
          </div>

          <h3 className="mt-6 text-base font-semibold">Or one photo</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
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
          <ul aria-label="Photos" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {matching.slice(0, shown).map((photo) => (
              <li key={photo.id}>
                <button
                  type="button"
                  aria-label={`Photo by ${photo.by}`}
                  aria-pressed={photoId === photo.id}
                  disabled={isPending}
                  onClick={() => setBackground({ kind: 'photo', id: photo.id })}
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
                  {photoId === photo.id && (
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
          <p className="mt-4 text-sm text-muted-foreground">
            Photos provided by{' '}
            <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="underline underline-offset-3">
              Pexels
            </a>
            .
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {saveBackgroundForBoat && (
            // Saving what already is the boat's would change nothing.
            <Button variant="secondary" disabled={isSaving || isBoats} onClick={() => void forEveryone()}>
              Use for everyone
            </Button>
          )}
          <DialogClose render={<Button />}>Done</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface ChoiceProps {
  label: string
  detail: string
  isChosen: boolean
  disabled: boolean
  onChoose: () => void
}

function Choice({ label, detail, isChosen, disabled, onChoose }: ChoiceProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      disabled={disabled}
      onClick={onChoose}
      className={cn(
        'rounded-lg border p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        isChosen ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted'
      )}
    >
      <span className="block font-semibold">{label}</span>
      <span className="block text-sm text-muted-foreground">{detail}</span>
    </button>
  )
}
