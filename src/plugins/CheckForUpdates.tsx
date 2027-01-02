import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { StoreUnreachable, useCheckForUpdates } from '@/server/queries'

/** For a page's More menu. */
export function CheckForUpdates() {
  const check = useCheckForUpdates()
  return (
    <DropdownMenuItem
      onClick={() =>
        toast.promise(check.mutateAsync(), {
          loading: 'Checking for updates…',
          success: 'Checked for updates',
          error: (problem) => ({
            message: 'Couldn’t check for updates',
            description: problem instanceof StoreUnreachable ? 'This needs the internet.' : undefined
          })
        })
      }
    >
      <RefreshCw /> Check for updates
    </DropdownMenuItem>
  )
}
