import { useEffect } from 'react'
import { Card, Row } from '@/components/Card'
import { Field } from '@/components/Field'
import { Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { BUILD } from './ladder'
import { LOWEST_VOLUME, sounder, useIsTestingSound, useSoundSettings } from './sounder'

/** Whether this device makes sound for notifications and how loud, on the Preferences page. */
export function SoundSettings() {
  const { isOn, volume } = useSoundSettings()
  const isTesting = useIsTestingSound()
  useEffect(() => () => sounder.test(false), [])
  return (
    <Section
      title="Sound"
      description="Chimes and alarms on this device, while this page is open and the screen is on."
    >
      <Card>
        <Row
          title="Sound"
          htmlFor="sound"
          end={<Switch id="sound" checked={isOn} onCheckedChange={(isOn) => sounder.change({ isOn })} />}
        />
        {isOn && (
          <div className="border-b">
            <Field label="Volume" isGroup>
              {() => (
                <Slider
                  label="Volume"
                  min={LOWEST_VOLUME}
                  max={100}
                  step={5}
                  value={volume}
                  onValueChange={(volume) => sounder.change({ volume })}
                />
              )}
            </Field>
          </div>
        )}
        {isOn && (
          <Row
            title="Test alarm"
            line={`Gets louder for ${BUILD.seconds} seconds.`}
            end={
              <Button variant="secondary" size="sm" onClick={() => sounder.test(!isTesting)}>
                {isTesting ? 'Stop' : 'Test'}
              </Button>
            }
          />
        )}
      </Card>
    </Section>
  )
}
