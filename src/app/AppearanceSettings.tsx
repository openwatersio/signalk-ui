import { Card } from '@/components/Card'
import { Section } from '@/components/Page'
import { SelectRow } from '@/components/SelectRow'
import { BackgroundRow } from '@/home/BackgroundSettings'
import { OWN } from '@/settings/pages'
import { SoughtRow } from '@/settings/SoughtRow'
import type { Theme } from './theme'
import { LOOKS } from './look'
import { setTheme, useLook, useTheme } from './theme'

/**
 * Chooses the colors and what is behind Home, on the first page of Settings. The colors are kept on this device, since each
 * screen has its own light. The background follows the person, as the rest of Home does.
 */
export function AppearanceSettings() {
  const theme = useTheme()
  const look = useLook()
  return (
    <Section title="Appearance">
      <Card>
        <SoughtRow id={OWN.colors}>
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
        </SoughtRow>
        <BackgroundRow />
      </Card>
    </Section>
  )
}
