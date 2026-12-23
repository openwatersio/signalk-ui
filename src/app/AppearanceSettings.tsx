import { Card } from '@/components/Card'
import { Option } from '@/components/Option'
import { Section } from '@/components/Page'
import type { Look } from './look'
import { LOOKS, setTheme, useLook, useTheme } from './theme'

/** Chooses the colors, on the Preferences page. The choice is kept on this device, since each screen has its own light. */
export function AppearanceSettings() {
  const theme = useTheme()
  const look = useLook()
  return (
    <Section title="Appearance" description="The colors on this device.">
      <Card role="radiogroup" aria-label="Appearance">
        <Option
          title="Automatic"
          line={theme === 'auto' ? `Follows the boat. ${LOOKS[look]} now.` : 'Follows the boat.'}
          isChosen={theme === 'auto'}
          onChoose={() => setTheme('auto')}
        />
        {Object.entries(LOOKS).map(([value, label]) => (
          <Option
            key={value}
            title={label}
            line={value === 'night' ? 'Red, to keep your night vision.' : undefined}
            isChosen={theme === value}
            onChoose={() => setTheme(value as Look)}
          />
        ))}
      </Card>
    </Section>
  )
}
