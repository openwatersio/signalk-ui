import { Page } from '@/components/Page'
import { Photos } from '@/home/Photos'
import { useLayout } from '@/home/useLayout'

/** Chooses one photo to have behind every page, for whoever is looking. */
export function PhotosPage() {
  const { background, setBackground, isPending, error } = useLayout()
  return (
    <Page title="Photos" back="/settings">
      <Photos
        chosen={background.own?.kind === 'photo' ? background.own.id : undefined}
        isDisabled={isPending || !!error}
        onChoose={(id) => setBackground({ kind: 'photo', id })}
      />
    </Page>
  )
}
