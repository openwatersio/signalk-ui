import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { useLeadingToast } from '@/components/useLeadingToast'
import { useUnitsWarning } from './unitPresets'

/** What the last change to a preset left undone. Kept on the pages about units until a later change puts it right. */
export function UnitsWarning() {
  const warning = useUnitsWarning()
  return warning && <Card className="mb-5 px-4 py-3.5">{warning}</Card>
}

/** Says how a change to a preset turned out, in one message with what it left undone. */
export function useSayPresetChanged() {
  const sayLeadingTo = useLeadingToast()
  return (words: string, warning: string | undefined) => {
    if (warning) sayLeadingTo('/settings/units', words, { type: 'warning', description: warning })
    else toast.success(words)
  }
}
