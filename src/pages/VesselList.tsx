import { useEffect, useMemo, useState } from 'react'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { useDistance } from '@/data/useBoatData'
import {
  addressOf,
  byDistance,
  distanceBetween,
  holdOrder,
  KINDS,
  matchesVessel,
  vesselName,
  type Kind,
  type Position,
  type Vessel
} from '@/data/vessels'

interface VesselListProps {
  /** Undefined until the server has answered. */
  vessels?: readonly Vessel[]
  /** Your own position, to sort by and measure from. */
  from?: Position
  query: string
  /** The context of the vessel open beside the list. */
  open?: string
}

/** AIS from the internet can bring thousands, and drawing them all keeps a tablet too busy to scroll. */
const ROWS_AT_A_TIME = 200

/** Everything Signal K hears besides your own boat, nearest first, each leading to its data. */
export function VesselList({ vessels, from, query, open }: VesselListProps) {
  const distanceText = useDistance()
  const [limit, setLimit] = useState(ROWS_AT_A_TIME)
  const found = useMemo(
    () =>
      byDistance(
        (vessels ?? []).filter((vessel) => matchesVessel(vessel, query)),
        from
      ),
    [vessels, from, query]
  )
  const held = useHeldOrder(found, !!from, query)
  // One heard later is at the end of the held order, but still shows when it's close.
  const near = new Set(from && found.slice(0, limit))
  const shown = held.filter((vessel, i) => i < limit || near.has(vessel))
  if (!vessels) return <Loading />
  if (!vessels.length)
    return <Message title="No other vessels">They show up here when AIS or another connection reports them.</Message>
  if (!found.length) return <Message title="Nothing matches">Try part of a name, an MMSI or a call sign.</Message>
  const groups = (Object.keys(KINDS) as Kind[])
    .map((kind) => ({ kind, members: shown.filter((vessel) => vessel.kind === kind) }))
    .filter(({ members }) => members.length)
  const card = (members: Vessel[]) => (
    <Card>
      {members.map((vessel) => (
        <Row
          key={vessel.context}
          to={addressOf(vessel.context, '')}
          current={vessel.context === open}
          title={vesselName(vessel)}
          line={[vessel.type, vessel.name && vessel.mmsi].filter(Boolean).join(' · ') || undefined}
          end={
            from &&
            vessel.position && (
              <span className="tabular-nums">{distanceText(distanceBetween(from, vessel.position))}</span>
            )
          }
        />
      ))}
    </Card>
  )
  // One kind needs no heading, unless it isn't what the list is named for.
  const isPlain = found.every((vessel) => vessel.kind === 'vessels')
  return (
    <div className="[&>section:first-child]:mt-0">
      {groups.map(({ kind, members }) => (
        <Section key={kind} title={isPlain ? undefined : KINDS[kind]}>
          {card(members)}
        </Section>
      ))}
      {found.length > shown.length && (
        <div className="mt-6 text-center">
          <Button variant="outline" onClick={() => setLimit(limit + ROWS_AT_A_TIME)}>
            Show more
          </Button>
          <p className="mt-2 text-sm text-muted-foreground">
            {found.length - shown.length} more. Search finds any of them.
          </p>
        </div>
      )}
    </div>
  )
}

/** The first positions come in over a moment, and the order is right once they have. */
const SETTLE_MS = 3000

/** Holds the order still once the list has settled, so a row doesn't move as someone goes to tap it. A new search starts over. */
function useHeldOrder(sorted: Vessel[], isMeasured: boolean, query: string): Vessel[] {
  const [isHeld, setIsHeld] = useState(false)
  const [order, setOrder] = useState<string[]>([])
  const hasSome = sorted.length > 0
  // Your own position can come late, and is worth one new order. Losing it isn't.
  const [wasMeasured, setWasMeasured] = useState(isMeasured)
  if (isMeasured && !wasMeasured) setWasMeasured(true)
  useEffect(() => {
    if (!hasSome) return
    const timer = setTimeout(() => setIsHeld(true), SETTLE_MS)
    return () => {
      clearTimeout(timer)
      setIsHeld(false)
    }
  }, [hasSome, wasMeasured, query])
  const contexts = sorted.map((vessel) => vessel.context)
  const next = isHeld ? holdOrder(order, contexts) : contexts
  if (next.length !== order.length || next.some((context, i) => context !== order[i])) setOrder(next)
  const byContext = new Map(sorted.map((vessel) => [vessel.context, vessel]))
  return next.map((context) => byContext.get(context)!)
}
