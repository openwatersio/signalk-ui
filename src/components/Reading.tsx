import { Fragment } from 'react'
import { valueParts, type Meta } from '@/data/model'
import { Sided } from './Sided'

/** A value from the boat, with a chevron on the side an angle is on. */
export function Reading({ value, meta, path }: { value: unknown; meta?: Meta; path: string }) {
  return valueParts(value, meta, path).map(({ name, text, side }, index) => (
    <Fragment key={name ?? index}>
      {index > 0 && ', '}
      {name && `${name} `}
      {side === undefined ? text : <Sided side={side ?? undefined}>{text}</Sided>}
    </Fragment>
  ))
}
