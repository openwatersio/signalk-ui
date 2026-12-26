import { Card } from '@/components/Card'
import { Section } from '@/components/Page'
import { SelectRow } from '@/components/SelectRow'
import type { Theme } from './theme'
import { LOOKS } from './look'
import { setTheme, useLook, useTheme } from './theme'

/** Chooses the colors, on the first page of Settings. The choice is kept on this device, since each screen has its own light. */
export function AppearanceSettings() {
  const theme = useTheme()
  const look = useLook()
  return (
    <Section title="Appearance" description="The colors on this device.">
      <Card>
        <SelectRow
          title="Colors"
          value={theme}
          options={[
            { value: 'auto', label: 'Automatic', line: `Follows the boat. ${LOOKS[look]} now.` },
            ...Object.entries(LOOKS).map(([value, label]) => ({
              value,
              label,
              line: value === 'night' ? 'Red, to keep your night vision.' : undefined
            }))
          ]}
          onChange={(value) => setTheme(value as Theme)}
        />
      </Card>
    </Section>
  )
}
