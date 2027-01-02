import { Check } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { SizeIcon } from '@/widgets/Widget'
import { APP_SIZES } from './AppSettings'

interface AppSizesProps {
  isPane?: boolean
  /** Missing when the page has no room for it that way. */
  onIcon?: () => void
  onPane?: () => void
}

/** The sizes an app comes in, in the menu it has while Home is edited. */
export function AppSizes({ isPane = false, onIcon, onPane }: AppSizesProps) {
  return (
    <>
      <DropdownMenuItem disabled={isPane && !onIcon} onClick={onIcon}>
        <SizeIcon size="1x1" /> {APP_SIZES.icon}
        {!isPane && <Check className="ml-auto" />}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!isPane && !onPane} onClick={onPane}>
        <SizeIcon size="2x2" /> {APP_SIZES.pane}
        {isPane && <Check className="ml-auto" />}
      </DropdownMenuItem>
    </>
  )
}
