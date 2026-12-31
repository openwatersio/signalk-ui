import { useNavigate } from 'react-router'
import { useLook } from '@/app/theme'
import { SelectRow, type SelectOption } from '@/components/SelectRow'
import { useLogin } from '@/server/queries'
import { OWN } from '@/settings/pages'
import { SoughtRow } from '@/settings/SoughtRow'
import { usePhotos, type Photo } from './backgrounds'
import type { Background } from './layout'
import { useLayout } from './useLayout'

/** Stands for following the boat's default in the list. Not a kind of background. */
const DEFAULT = ':default'

const nameOf = (choice: Background, photos: Photo[]) => {
  if (choice.kind !== 'photo') return choice.kind === 'auto' ? 'Automatic' : 'None'
  // A later version may no longer have the photo.
  const by = photos.find((photo) => photo.id === choice.id)?.by
  return by ? `Photo by ${by}` : 'Photo'
}

/** What can be behind every page. One photo is among them once it has been chosen from all of them. */
export const backgroundOptions = (chosen: Background | undefined, photos: Photo[]): SelectOption[] => [
  { value: 'auto', label: 'Automatic', line: 'A photo to suit the weather and the light.' },
  { value: 'none', label: 'None', line: 'The plain page.' },
  ...(chosen?.kind === 'photo' ? [{ value: 'photo', label: nameOf(chosen, photos), short: 'Photo' }] : [])
]

/**
 * Chooses what is behind every page, on the first page of Settings. A choice takes effect at once and is this person's
 * own, over the boat's default. See docs/specs/home.md for where it is kept.
 */
export function BackgroundRow() {
  const photos = usePhotos()
  const navigate = useNavigate()
  const { background, setBackground, isPending, error } = useLayout()
  const look = useLook()
  // Without security, Signal K keeps nothing for the boat's apps, so there is no default to follow.
  const hasDefault = !!useLogin().data?.authenticationRequired
  // Without the plugin's list there is nothing to choose between.
  if (!photos?.length) return null
  return (
    <SoughtRow id={OWN.background}>
      <SelectRow
        title="Background"
        line={
          look === 'night' && (
            <span className="whitespace-normal">The Night colors show no photo, to keep your night vision.</span>
          )
        }
        // Nothing says that a choice that can't be read is the default.
        value={isPending || error ? '' : (background.own?.kind ?? (hasDefault ? DEFAULT : 'auto'))}
        disabled={isPending || !!error}
        options={[
          ...(hasDefault
            ? [
                {
                  value: DEFAULT,
                  label: 'Default',
                  line: background.isBoatKnown && nameOf(background.boat ?? { kind: 'auto' }, photos)
                }
              ]
            : []),
          ...backgroundOptions(background.own, photos)
        ]}
        onChange={(value) => setBackground(value === DEFAULT ? undefined : { kind: value as 'auto' | 'none' })}
        action={{ label: 'Select photo…', onSelect: () => void navigate('/settings/photos') }}
      />
    </SoughtRow>
  )
}
