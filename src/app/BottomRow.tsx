import { useRef, useState, type PointerEvent } from 'react'
import { cn } from 'cn'
import { Check, ChevronsUpDown, Menu, Plus, Search } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { usePublishedHeight } from '@/components/usePublishedHeight'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ArrangeMenu, Handle, useArranged } from '@/home/ArrangeMenu'
import { useSharedDashboards, type useDashboardPlaces } from '@/home/dashboards'
import { PageIcon } from '@/home/PageIcon'
import { useIsAdmin } from '@/server/queries'
import { NAVIGATION, SETTINGS } from './navigation'

type Places = ReturnType<typeof useDashboardPlaces>['places']

interface BottomRowProps {
  places: Places
  /** The id of the one that shows. */
  current?: string
}

// What opens from the row is above the line of an alarm, which can still be touched between them. See toasts.css.
const OVER_ALARM = 'pointer-events-none pb-[calc(var(--alarm-line,-0.75rem)+0.75rem)]'
const OVER_ALARM_POPUP = 'pointer-events-auto max-h-[calc(var(--available-height)-var(--alarm-line,-0.75rem)-0.75rem)]'

/** The main menu on a phone, under a dashboard: the other places, the dashboard that shows, and search. */
export function BottomRow({ places, current }: BottomRowProps) {
  const isAdmin = useIsAdmin()
  const { arrange, find } = useSharedDashboards()
  const row = useRef<HTMLElement>(null)
  // The line of an alarm is above it. See toasts.css.
  usePublishedHeight(row, '--row')
  const rest = [...NAVIGATION.filter(({ admins }) => isAdmin || !admins), SETTINGS]
  return (
    <nav
      ref={row}
      aria-label="Main"
      // One piece with the panel of a dashboard that has an app in place.
      className="flex flex-none items-center gap-3 border-t bg-background px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] group-has-[[data-panel]]/shell:border-t-transparent group-has-[[data-panel]]/shell:bg-(--solid) in-data-photo:bg-card"
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="raised" size="icon" aria-label="Menu" title="Menu" disabled={!!arrange} />}
        >
          <Menu />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          aria-label="Menu"
          data-row-menu
          positionerClassName={OVER_ALARM}
          className={OVER_ALARM_POPUP}
        >
          {/* It opens upward, so what comes next in the menu is nearest to the button. */}
          {rest.toReversed().map(({ label, icon: Icon, to }) => (
            <DropdownMenuItem key={to} render={<Link to={to} />}>
              <Icon className="size-5" /> {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Switcher places={places} current={current} />
      <Button variant="raised" size="icon" aria-label="Search" title="Search" disabled={!find} onClick={find}>
        <Search />
      </Button>
    </nav>
  )
}

/** How far the name is swiped to go to another dashboard, and what a touch that slips stays under. */
const SWIPE_PX = 40
const SLIP_PX = 8

/** The name of the dashboard that shows. A swipe on it goes to the one beside it, and a touch lists them all. */
function Switcher({ places, current }: BottomRowProps) {
  const { add } = useSharedDashboards()
  const navigate = useNavigate()
  const button = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  // How far a finger has it, and which way the last one went, where the next name comes from.
  const [moved, setMoved] = useState(0)
  const [went, setWent] = useState(0)
  const pressed = useRef<{ id: number; x: number }>(undefined)
  const wasSwiped = useRef(false)
  const at = Math.max(
    0,
    places.findIndex(({ id }) => id === current)
  )
  const shown = places[at]!
  const isOnly = places.length < 2
  const onPointerDown = (event: PointerEvent) => {
    wasSwiped.current = false
    if (!event.isPrimary || event.button !== 0 || isOnly) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pressed.current = { id: event.pointerId, x: event.clientX }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (pressed.current?.id !== event.pointerId) return
    const across = event.clientX - pressed.current.x
    if (Math.abs(across) > SLIP_PX) wasSwiped.current = true
    // It gives a little at each end, where there is nothing to go to.
    if (wasSwiped.current) setMoved(places[at - Math.sign(across)] ? across : across / 5)
  }
  const onPointerEnd = (event: PointerEvent) => {
    if (pressed.current?.id !== event.pointerId) return
    const across = event.clientX - pressed.current.x
    pressed.current = undefined
    setMoved(0)
    const next = places[at - Math.sign(across)]
    if (event.type === 'pointercancel' || Math.abs(across) < SWIPE_PX || !next) return
    setWent(Math.sign(across))
    void navigate(next.to, { state: next.state })
  }
  return (
    <ArrangeMenu
      // As they are listed.
      ids={places.map(({ id }) => id).toReversed()}
      draw={(id) => {
        const index = places.findIndex((each) => each.id === id)
        return (
          index >= 0 && (
            <span className="flex items-center gap-3 px-2">
              <PageIcon page={places[index]!} index={index} className="size-5 flex-none" />
              <span className="truncate">{places[index]!.name}</span>
            </span>
          )
        )
      }}
    >
      <Button
        ref={button}
        variant="raised"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        disabled={isOnly && !add}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={(event) => {
          // The click that ends a swipe. One from a key has no count.
          const isSwipe = wasSwiped.current && event.detail > 0
          wasSwiped.current = false
          if (!isSwipe) setIsOpen(true)
        }}
        // With only one there is nothing to choose, and its name still says where someone is.
        className="min-w-0 flex-1 touch-none overflow-hidden disabled:opacity-100"
      >
        <span
          key={shown.id}
          style={moved ? { translate: `${moved}px` } : undefined}
          className={cn(
            'flex min-w-0 items-center gap-2',
            !moved && 'transition-[translate] duration-200 motion-reduce:transition-none',
            went && 'animate-in duration-200 fade-in-0 motion-reduce:animate-none',
            went < 0 && 'slide-in-from-right-8',
            went > 0 && 'slide-in-from-left-8'
          )}
        >
          <PageIcon page={shown} index={at} className="size-5 flex-none" />
          <span className="truncate">{shown.name}</span>
        </span>
        {(!isOnly || add) && <ChevronsUpDown className="size-4 flex-none text-muted-foreground" />}
      </Button>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          side="top"
          align="center"
          aria-label="Dashboards"
          anchor={button}
          finalFocus={button}
          data-row-menu
          positionerClassName={OVER_ALARM}
          className={cn(OVER_ALARM_POPUP, 'w-64')}
        >
          {add && (
            <>
              <DropdownMenuItem onClick={add}>
                <Plus className="size-5" /> Add a dashboard
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {/* The first is nearest to the button, as in any menu that opens upward. */}
          {places
            .map((place, index) => <Dashboard key={place.id} {...place} index={index} isShown={index === at} />)
            .toReversed()}
        </DropdownMenuContent>
      </DropdownMenu>
    </ArrangeMenu>
  )
}

function Dashboard({ index, isShown, ...place }: Places[number] & { index: number; isShown: boolean }) {
  const { spot, hasHandle } = useArranged(place.id)
  return (
    <DropdownMenuItem
      {...spot}
      render={<Link to={place.to} state={place.state} aria-current={isShown ? 'page' : undefined} />}
    >
      <PageIcon page={place} index={index} className="size-5 flex-none" />
      <span className="min-w-0 flex-1 truncate">{place.name}</span>
      {isShown && <Check className="size-5 flex-none text-primary" />}
      {hasHandle && <Handle className="size-5" />}
    </DropdownMenuItem>
  )
}
