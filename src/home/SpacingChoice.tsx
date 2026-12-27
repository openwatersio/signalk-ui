import { DropdownMenuRadioGroup } from '@/components/ui/dropdown-menu'
import { Menu } from '@base-ui/react/menu'
import { SPACINGS, type Spacing } from './spacing'

const NAMES: Record<Spacing, string> = { none: 'None', tight: 'Tight', loose: 'Loose' }
// Of 24: from the edge and between, and how round each corner is.
const DRAWN: Record<Spacing, [edge: number, gap: number, round: number]> = {
  none: [1, 0, 0],
  tight: [2, 2, 2],
  loose: [5, 2, 2]
}

function Picture({ spacing }: { spacing: Spacing }) {
  const [edge, gap, round] = DRAWN[spacing]
  const size = (24 - 2 * edge - gap) / 2
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-7">
      {[0, 1, 2, 3].map((at) => (
        <rect
          key={at}
          x={edge + (at % 2) * (size + gap)}
          y={edge + Math.floor(at / 2) * (size + gap)}
          width={size}
          height={size}
          rx={round}
          fill="currentColor"
          fillOpacity={spacing === 'none' ? 0 : 0.5}
          stroke="currentColor"
          strokeWidth={spacing === 'none' ? 1 : 0}
        />
      ))}
    </svg>
  )
}

/** How much space a dashboard has, for its menu. The menu stays open, since the dashboard behind it shows each one. */
export function SpacingChoice({ value, onChange }: { value: Spacing; onChange: (spacing: Spacing) => void }) {
  return (
    <DropdownMenuRadioGroup
      aria-label="Spacing"
      value={value}
      onValueChange={(next: Spacing) => next !== value && onChange(next)}
    >
      <div aria-hidden className="px-3 pt-1.5 pb-1 text-sm text-muted-foreground">
        Spacing
      </div>
      <div role="presentation" className="flex gap-1">
        {SPACINGS.map((each) => (
          <Menu.RadioItem
            key={each}
            value={each}
            closeOnClick={false}
            className="flex min-h-16 flex-1 cursor-default flex-col items-center justify-center gap-1 rounded-md text-sm outline-hidden select-none focus:bg-accent data-checked:text-primary data-checked:ring-2 data-checked:ring-primary data-checked:ring-inset"
          >
            <Picture spacing={each} />
            {NAMES[each]}
          </Menu.RadioItem>
        ))}
      </div>
    </DropdownMenuRadioGroup>
  )
}
