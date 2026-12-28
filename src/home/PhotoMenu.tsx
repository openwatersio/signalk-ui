import { ExternalLink, SkipForward } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { nextPhoto, useShownBackground } from './backgrounds'

/** Who took the photo behind the page, and a way on to the next. Nothing without a photo. */
export function PhotoMenu() {
  const photo = useShownBackground()
  if (!photo) return null
  return (
    <>
      <DropdownMenuSeparator />
      {/* A photo someone picked stays until they pick another. The menu stays open, since the next may not suit either. */}
      {!photo.isChosen && (
        <DropdownMenuItem closeOnClick={false} onClick={nextPhoto}>
          <SkipForward /> Next photo
        </DropdownMenuItem>
      )}
      {/* Leads to the photo's page on Pexels, which is the link Pexels asks for. */}
      <DropdownMenuItem render={<a href={photo.url} target="_blank" rel="noreferrer" />}>
        <ExternalLink />
        {/* A name can be one word longer than the menu is wide. */}
        <span className="min-w-0 wrap-anywhere">Photo by {photo.by}</span>
      </DropdownMenuItem>
    </>
  )
}
