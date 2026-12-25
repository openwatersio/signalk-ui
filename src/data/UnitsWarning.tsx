import { Card } from '@/components/Card'
import { useLeadingToast } from '@/components/useLeadingToast'
import { useUnitsWarning } from './unitPresets'

/** What the last change to a preset left undone. Kept on the pages about units until a later change puts it right. */
export function UnitsWarning() {
  const warning = useUnitsWarning()
  return warning && <Card className="mb-5 px-4 py-3.5">{warning}</Card>
}

/** Says what a change to a preset left undone. One that left nothing says nothing. */
export function useSayPresetUnfinished() {
  const sayLeadingTo = useLeadingToast()
  return (words: string, warning: string | undefined) => {
    if (warning) sayLeadingTo('/settings/units', words, { description: warning })
  }
}
