import { ExternalLink, Image, Settings2, SkipForward } from 'lucide-react'
import { Link } from 'react-router'
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { settingAddress } from '@/settings/find'
import { OWN } from '@/settings/pages'
import { nextPhoto, usePhotos, useShownBackground } from './backgrounds'

/** Who took the photo behind the page, a way on to the next, and the way to choose. Nothing without photos to choose from. */
export function BackgroundMenu() {
  const photos = usePhotos()
  const photo = useShownBackground()
  if (!photos?.length) return null
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Image /> Background
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
        {/* Leads to the photo's page on Pexels, which is the link Pexels asks for. */}
        {photo && (
          <DropdownMenuItem render={<a href={photo.url} target="_blank" rel="noreferrer" />}>
            <ExternalLink />
            {/* A name can be one word longer than the menu is wide. */}
            <span className="min-w-0 wrap-anywhere">Photo by {photo.by}</span>
          </DropdownMenuItem>
        )}
        {/* A photo someone picked stays until they pick another. The menu stays open, since the next may not suit either. */}
        {photo && !photo.isChosen && (
          <DropdownMenuItem closeOnClick={false} onClick={nextPhoto}>
            <SkipForward /> Next photo
          </DropdownMenuItem>
        )}
        <DropdownMenuItem render={<Link to={settingAddress('/settings', [OWN.background])} />}>
          <Settings2 /> Settings
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
