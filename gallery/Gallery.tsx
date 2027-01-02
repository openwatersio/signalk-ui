import { Component, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from 'cn'
import { LOOKS, type Look } from '@/app/look'
import { GRID, SPANS } from '@/home/grid'
import type { Size } from '@/home/model'
import { drawnAt, unitsOf } from '@/home/places'
import { TYPES } from '@/widgets/catalog'
import type { WidgetType } from '@/widgets/types'
import { Widget } from '@/widgets/Widget'
import { statesOf, type State } from './states'

/**
 * The screens tiles are drawn for, and how wide Home's grid is on each with the spacing it starts with: the screen without the menu and
 * the space at the page's edges.
 */
const SCREENS = {
  tablet: { name: 'Tablet', width: 1180, grid: 1180 - 240 - 2 * 4 },
  // The narrowest that has four columns, which are smaller here than on a narrower phone with three.
  phone: { name: 'Phone', width: 360, grid: 360 - 2 * 4 }
}
/** Tablet tiles drawn larger, as on a dashboard with few widgets. */
const LARGER = [
  { id: 'twice', name: 'Tablet, twice the size', scale: 2 },
  { id: 'four', name: 'Tablet, four times the size', scale: 4 }
]
type Screen = keyof typeof SCREENS
const SCREEN_IDS = Object.keys(SCREENS) as Screen[]

type Boxes = Record<string, { width: number; height: number }>
const boxOf = (screen: string, size: Size) => `${screen} ${size}`

/** Home's own grid at each screen's width, out of sight, measured for how large a tile of each size comes out. */
function Measure({ onMeasure }: { onMeasure: (boxes: Boxes) => void }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const boxes: Boxes = {}
    for (const tile of root.current!.querySelectorAll<HTMLElement>('[data-box]')) {
      const { width, height } = tile.getBoundingClientRect()
      boxes[tile.dataset.box!] = { width, height }
    }
    onMeasure(boxes)
  }, [onMeasure])
  return (
    <div ref={root} aria-hidden className="invisible absolute h-0 w-0 overflow-hidden">
      {SCREEN_IDS.map((screen) => (
        <div key={screen} className="@container" style={{ width: SCREENS[screen].grid }}>
          <ul className={cn(GRID.tight, 'mx-0 mb-0')}>
            {(Object.keys(SPANS) as Size[]).map((size) => (
              // Home leaves the same space around a widget, for its focus ring.
              <li key={size} className={cn('flex min-w-0 p-1', SPANS[size])}>
                <div data-box={boxOf(screen, size)} className="w-full" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** Keeps a widget that throws from taking the page with it. */
class Tile extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}
  static getDerivedStateFromError = (error: Error) => ({ error })
  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <p role="alert" className="h-full overflow-hidden border-2 border-destructive p-1 text-xs text-destructive">
        {error.message}
      </p>
    )
  }
}

interface GalleryProps {
  look?: Look
  /** The id of the one type to show. */
  only?: string
  /** Leaves out the states it is false for. */
  filter?: (state: State) => boolean
}

/** Every widget type in every state, at each size it comes in, as large as Home draws it on a tablet and on a phone. */
export function Gallery({ look = 'light', only, filter = () => true }: GalleryProps) {
  const [boxes, setBoxes] = useState<Boxes>({})
  const types = only ? TYPES.filter(({ id }) => id === only) : TYPES
  const address = (next: Look, widget = only) => `?${new URLSearchParams({ look: next, ...(widget && { widget }) })}`
  return (
    <main className="w-max min-w-full px-2 pb-12">
      <Measure onMeasure={setBoxes} />
      <header className="flex flex-col gap-3 px-4 py-6">
        <h1 className="text-3xl font-bold tracking-tight">Widgets</h1>
        <Choices
          label="Colors"
          choices={Object.entries(LOOKS).map(([id, name]) => ({
            name,
            to: address(id as Look),
            isCurrent: id === look
          }))}
        />
        <Choices
          label="Widget"
          choices={[
            { name: 'All', to: address(look, ''), isCurrent: !only },
            ...TYPES.map(({ id, name }) => ({ name, to: address(look, id), isCurrent: id === only }))
          ]}
        />
      </header>
      {types.length ? (
        types.map((type) => <Type key={type.id} type={type} boxes={boxes} states={statesOf(type).filter(filter)} />)
      ) : (
        <p>There is no widget called “{only}”.</p>
      )}
    </main>
  )
}

interface ChoicesProps {
  label: string
  choices: { name: string; to: string; isCurrent: boolean }[]
}

function Choices({ label, choices }: ChoicesProps) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1 text-sm">
      <span className="w-16 text-muted-foreground">{label}</span>
      {choices.map(({ name, to, isCurrent }) => (
        <a
          key={to}
          href={to}
          aria-current={isCurrent || undefined}
          className="rounded-full px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground aria-[current]:bg-foreground/15 aria-[current]:text-foreground"
        >
          {name}
        </a>
      ))}
    </nav>
  )
}

function Type({ type, boxes, states }: { type: WidgetType; boxes: Boxes; states: State[] }) {
  // One size is enough at four times: the widest that is one row high, which keeps the page short.
  const largest = (['2x1', '1x1'] as const).filter((size) => type.sizes.includes(size)).slice(0, 1)
  const scaled = (box: Boxes[string] | undefined, scale: number) =>
    box && { width: box.width * scale, height: box.height * scale }
  const columns = [
    ...SCREEN_IDS.flatMap((screen) =>
      type.sizes.map((size, index) => ({
        screen: screen as string,
        size,
        drawn: size,
        box: boxes[boxOf(screen, size)],
        isFirst: index === 0
      }))
    ),
    ...LARGER.flatMap(({ id, scale }) =>
      // The largest are shown at one size only, one row tall, so that the page stays short enough to take a picture of.
      (scale > 2 ? largest : type.sizes).map((size, index) => ({
        screen: id,
        size,
        // A tile this large shows what Home shows in as many cells.
        drawn: drawnAt([0, 0, ...(unitsOf(size).map((cells) => cells * scale) as [number, number])], type.sizes),
        box: scaled(boxes[boxOf('tablet', size)], scale),
        isFirst: index === 0
      }))
    )
  ]
  const between = (isFirst: boolean) => (isFirst ? 'pl-8' : 'pl-3')
  return (
    // Its own space on every side, so a picture of it has an edge.
    <section id={type.id} data-type={type.id} aria-labelledby={`${type.id}-name`} className="w-max p-4">
      <h2 id={`${type.id}-name`} className="text-xl font-semibold">
        <a href={`#${type.id}`}>{type.name}</a>
      </h2>
      <table className="mt-1 border-separate border-spacing-0 text-left text-sm">
        <thead className="sticky top-0 z-10 bg-background">
          <tr>
            <td />
            {SCREEN_IDS.map((screen) => (
              <th key={screen} scope="colgroup" colSpan={type.sizes.length} className="pt-2 pl-8 font-semibold">
                {SCREENS[screen].name}, {SCREENS[screen].width} wide
              </th>
            ))}
            {LARGER.map(({ id, name, scale }) => (
              <th
                key={id}
                scope="colgroup"
                colSpan={scale > 2 ? largest.length : type.sizes.length}
                className="pt-2 pl-8 font-semibold"
              >
                {name}
              </th>
            ))}
          </tr>
          <tr>
            <td />
            {columns.map(({ screen, size, box, isFirst }) => (
              <th
                key={boxOf(screen, size)}
                scope="col"
                className={cn('pb-1 text-xs font-normal text-muted-foreground', between(isFirst))}
              >
                {size}
                {box && ` · ${Math.round(box.width)}×${Math.round(box.height)}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {states.map((state) => (
            <tr key={state.id} id={`${type.id}-${state.id}`} className="align-top">
              <th scope="row" className="w-32 max-w-32 border-t py-3 font-medium">
                {state.name}
              </th>
              {columns.map(({ screen, size, drawn, box, isFirst }) => (
                <td key={boxOf(screen, size)} className={cn('border-t py-3', between(isFirst))}>
                  <div data-tile={boxOf(screen, size)} style={box}>
                    <Tile>
                      <Widget item={{ ...state.item, size: drawn }} context={state.context} />
                    </Tile>
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
