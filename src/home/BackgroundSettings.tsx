import { useState } from 'react'
import { cn } from 'cn'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { useLook } from '@/app/theme'
import { Card } from '@/components/Card'
import { Option } from '@/components/Option'
import { Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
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

// Enough to fill the screen a few times over. Each one shown is a photo the boat fetches and keeps.
const STEP = 48

/**
 * Chooses what is behind Home, on the Preferences page. A choice takes effect at once and is this person's own, over
 * whatever the boat has for everyone. See docs/specs/home.md for where it is kept.
 */
export function BackgroundSettings() {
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
  const nameOf = (choice: Background) => {
    if (choice.kind !== 'photo') return choice.kind === 'auto' ? 'Automatic' : 'None'
    const { id } = choice
    return `the photo by ${photos.find((photo) => photo.id === id)?.by ?? 'someone'}`
  }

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

  // Without the plugin's list there is nothing to choose between.
  if (!photos.length) return null
  return (
    <div role="group" aria-label="Home background">
      <Section
        title="Home background"
        description={
          look === 'night' ? 'The Night colors show no photo, to keep your night vision.' : 'What shows behind Home.'
        }
      >
        <Card role="radiogroup" aria-label="Background">
          {hasBoats && (
            <Option
              title="Same as the boat"
              line={background.boat && capitalized(nameOf(background.boat))}
              isChosen={isBoats}
              isDisabled={isPending}
              onChoose={() => setBackground(undefined)}
            />
          )}
          <Option
            title="Automatic"
            line="A photo to suit the weather and the light."
            isChosen={!isBoats && showing.kind === 'auto'}
            isDisabled={isPending}
            onChoose={() => setBackground({ kind: 'auto' })}
          />
          <Option
            title="None"
            line="The plain page."
            isChosen={!isBoats && showing.kind === 'none'}
            isDisabled={isPending}
            onChoose={() => setBackground({ kind: 'none' })}
          />
        </Card>
      </Section>
      {saveBackgroundForBoat && !isSame(showing, background.boat ?? { kind: 'auto' }) && (
        <Section>
          <Card>
            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-base leading-snug font-medium">Use {nameOf(showing)} for everyone</p>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                  Anyone who hasn’t chosen their own background sees it.
                </p>
              </div>
              <Button
                variant="secondary"
                className="self-start sm:self-auto"
                disabled={isSaving}
                onClick={() => void forEveryone()}
              >
                Use for everyone
              </Button>
            </div>
          </Card>
        </Section>
      )}
      <Section title="Or one photo">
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
        <ul
          aria-label="Photos"
          className="mt-3 grid grid-cols-2 gap-2 @xl:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-6"
        >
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
        <p className="mt-4 px-1 text-sm text-muted-foreground">
          Photos provided by{' '}
          <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="underline underline-offset-3">
            Pexels
          </a>
          .
        </p>
      </Section>
    </div>
  )
}

const isSame = (one: Background, other: Background) =>
  one.kind === other.kind && (one.kind !== 'photo' || other.kind !== 'photo' || one.id === other.id)
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
