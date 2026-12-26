import { Check } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { SizeIcon } from '@/widgets/Widget'
import { APP_SIZES } from './AppSettings'

interface AppSizesProps {
  isLarge?: boolean
  /** Missing when the page has no room for it that way. */
  onIcon?: () => void
  onLarge?: () => void
}

/** The sizes an app comes in, in the menu it has while Home is edited. */
export function AppSizes({ isLarge = false, onIcon, onLarge }: AppSizesProps) {
  return (
    <>
      <DropdownMenuItem disabled={isLarge && !onIcon} onClick={onIcon}>
        <SizeIcon size="1x1" /> {APP_SIZES.icon}
        {!isLarge && <Check className="ml-auto" />}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!isLarge && !onLarge} onClick={onLarge}>
        <SizeIcon size="2x2" /> {APP_SIZES.large}
        {isLarge && <Check className="ml-auto" />}
      </DropdownMenuItem>
    </>
  )
}
