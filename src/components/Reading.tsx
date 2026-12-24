import { Fragment } from 'react'
import { valueParts, type Meta, type ValuePart } from '@/data/model'
import { usePreferredUnits } from '@/data/unitPresets'
import { Sided } from './Sided'

interface ReadingProps {
  value: unknown
  meta?: Meta
  path: string
}

/** A value from the boat, with a chevron on the side an angle is on. */
export const Reading = (props: ReadingProps) =>
  // Only a value with parts needs the preferences, and a long list has few of those.
  typeof props.value === 'object' && props.value !== null ? (
    <InParts {...props} />
  ) : (
    <Parts parts={valueParts(props.value, props.meta, props.path)} />
  )

function InParts({ value, meta, path }: ReadingProps) {
  return <Parts parts={valueParts(value, meta, path, usePreferredUnits())} />
}

const Parts = ({ parts }: { parts: ValuePart[] }) =>
  parts.map(({ name, text, side }, index) => (
    <Fragment key={name ?? index}>
      {index > 0 && ', '}
      {name && `${name} `}
      {side === undefined ? text : <Sided side={side ?? undefined}>{text}</Sided>}
    </Fragment>
  ))
