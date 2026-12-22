import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useCheckForUpdates } from '@/server/queries'

/** For a page's More menu. */
export function CheckForUpdates() {
  const check = useCheckForUpdates()
  return (
    <DropdownMenuItem
      onClick={() =>
        toast.promise(check.mutateAsync(), {
          loading: 'Checking for updates…',
          success: 'Checked for updates',
          error: 'Couldn’t check for updates'
        })
      }
    >
      <RefreshCw /> Check for updates
    </DropdownMenuItem>
  )
}
