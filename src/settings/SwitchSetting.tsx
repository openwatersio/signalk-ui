import { useSearchParams } from 'react-router'
import { Row } from '@/components/Card'
import { Switch } from '@/components/ui/switch'
import { useSought } from './useSought'

interface SwitchSettingProps {
  name: string
  title: string
  line: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

/** A setting saved as soon as it's switched, last in its card. Settings search can lead to it by its name. */
export function SwitchSetting({ name, title, line, checked, disabled, onChange }: SwitchSettingProps) {
  const sought = useSought(name, useSearchParams()[0].get('setting') === name)
  return (
    <div {...sought}>
      <Row
        title={title}
        line={line}
        htmlFor={name}
        end={<Switch id={name} checked={checked} disabled={disabled} onCheckedChange={onChange} />}
      />
    </div>
  )
}
