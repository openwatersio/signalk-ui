import { Message } from '@/components/Message'
import { TYPES } from './catalog'
import { sampleOf } from './slots'
import type { WidgetType } from './types'
import { Preview } from './Widget'

interface WidgetTypesProps {
  /** Words to find in a type's name or what it says of itself. */
  query?: string
  onChoose: (type: WidgetType) => void
}

/** The kinds of widget there are, to pick one to set up. */
export function WidgetTypes({ query = '', onChoose }: WidgetTypesProps) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = TYPES.filter((type) =>
    words.every((word) => `${type.name} ${type.description} ${type.category}`.toLowerCase().includes(word))
  )
  if (!found.length) return <Message title="No widget matches" />
  return (
    <ul aria-label="Widgets" className="divide-y">
      {found.map((type) => (
        <li key={type.id}>
          <button
            type="button"
            onClick={() => onChoose(type)}
            className="flex w-full items-center gap-4 px-5 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
          >
            {/* Each at its smallest size, so every row's picture is the same shape whatever sizes the type has. */}
            <Preview {...sampleOf(type)} size={type.sizes.includes('1x1') ? '1x1' : type.defaultSize} scale={0.8} />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium">{type.name}</span>
              <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{type.description}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
