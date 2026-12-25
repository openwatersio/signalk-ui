import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Hand, Minus } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from 'cn'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { Item } from '@/data/model'
import { dataPath } from '@/pages/DataPage'
import { typeOf } from '@/widgets/catalog'
import { sizeOf, type Context } from '@/widgets/slots'
import { describe, SizeIcon, Widget } from '@/widgets/Widget'
import { SIZE_NAMES } from '@/widgets/WidgetSettings'
import { GRID, SPANS } from './grid'
import { isFocusTaken } from './menuFocus'
import type { LayoutPage, Size, WidgetItem } from './model'
import { foundAt, hideFound, resizeFound, sectionsOf, shiftFound, type Preset } from './presets'

interface FoundProps {
  preset: Preset
  page: LayoutPage
  items: readonly Item[]
  context: Context
  isEditing: boolean
  /** Nothing else is on the page, so when nothing is found either, this says so. */
  isAlone: boolean
  /**
   * The classes of the page's own grid, on a page whose arrangement is fixed. What it found can then be hidden, but
   * not resized, moved or made someone's own.
   */
  grid?: string
  onChange: (page: LayoutPage) => void
  /** Turns the page into an ordinary one, with what it found as widgets of its own. */
  onOwn: () => void
}

/**
 * What a ready-made page finds: a widget for everything of its kind on the boat, under a heading for each kind.
 * Nothing here is placed by hand, so nothing is dragged. While editing, a widget can be resized, moved among its kind, or hidden.
 */
export function Found({ preset, page, items, context, isEditing, isAlone, grid, onChange, onOwn }: FoundProps) {
  const sections = sectionsOf(preset, items, page)
  // Counted from what the boat has now. Something hidden that has since left the boat can't be shown again.
  const hidden = sections.reduce((count, section) => count + section.hidden, 0)
  const isEmpty = !sections.some((section) => section.widgets.length)
  return (
    <>
      {isEmpty && isAlone && (
        <Message title={sections.length ? 'Everything here is hidden' : 'Nothing to show yet'}>
          {sections.length
            ? 'It can be shown again while editing.'
            : `${preset.description} It fills in as the boat reports them.`}
        </Message>
      )}
      {sections.map(
        (section) =>
          section.widgets.length > 0 && (
            <section key={section.title} aria-label={section.title} className={cn('pt-3 first:pt-0', grid && 'flex-1')}>
              {/* One kind needs no heading: the page's name already says it. */}
              {sections.length > 1 && (
                <h2 className="px-1 pt-2 text-sm font-semibold text-muted-foreground in-data-photo:text-foreground/75">
                  {section.title}
                </h2>
              )}
              <ul className={grid ?? GRID}>
                {section.widgets.map((widget, index) => (
                  <FoundTile
                    key={widget.id}
                    item={widget}
                    context={context}
                    isEditing={isEditing}
                    isFixed={!!grid}
                    onResize={(size) => onChange(resizeFound(page, foundAt(widget), size))}
                    onHide={() => onChange(hideFound(page, foundAt(widget)))}
                    onEarlier={
                      index > 0 ? () => onChange(shiftFound(preset, items, page, foundAt(widget), -1)) : undefined
                    }
                    onLater={
                      index < section.widgets.length - 1
                        ? () => onChange(shiftFound(preset, items, page, foundAt(widget), 1))
                        : undefined
                    }
                  />
                ))}
              </ul>
            </section>
          )
      )}
      {/* What is done to everything the page found, said under it. */}
      {isEditing && (hidden > 0 || !grid) && (
        <div className="flex flex-wrap gap-2 px-1 pt-4">
          {hidden > 0 && (
            <Button variant="raised" size="sm" onClick={() => onChange(hideFound(page))}>
              <Eye /> Show {hidden} hidden
            </Button>
          )}
          {!isEmpty && !grid && (
            <Button
              variant="raised"
              size="sm"
              title="Turns these into widgets of your own, which stop following what the boat reports"
              onClick={onOwn}
            >
              <Hand /> Make this my own page
            </Button>
          )}
        </div>
      )}
    </>
  )
}

interface FoundTileProps {
  item: WidgetItem
  context: Context
  isEditing: boolean
  /** It fills its place in a fixed arrangement, whatever its size. */
  isFixed: boolean
  onResize: (size: Size) => void
  onHide: () => void
  onEarlier?: () => void
  onLater?: () => void
}

function FoundTile({ item, context, isEditing, isFixed, onResize, onHide, onEarlier, onLater }: FoundTileProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A menu left open when editing ends would open by itself the next time.
  if (!isEditing && isOpen) setIsOpen(false)
  const link = useRef<HTMLAnchorElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const type = typeOf(item.widget)
  const size = sizeOf(item, type)
  const said = describe(item, context)
  const opens = said.opens
  return (
    <li className={cn('relative flex min-w-0', !isFixed && SPANS[size])}>
      {/* The same link in both modes, as an arranged tile is. While editing it is the button for the menu. */}
      <Link
        ref={link}
        to={opens ? dataPath(opens.path, '', opens.source) : '/'}
        draggable={false}
        {...(isEditing
          ? { role: 'button', 'aria-label': `Arrange ${said.name}`, 'aria-haspopup': 'menu', 'aria-expanded': isOpen }
          : { 'aria-label': `${said.name}: ${said.text}` })}
        onClick={(event) => {
          if (!isEditing && opens) return
          event.preventDefault()
          if (isEditing) setIsOpen(true)
        }}
        onKeyDown={(event) => {
          if (!isEditing || event.key !== ' ') return
          event.preventDefault()
          setIsOpen(true)
        }}
        className="block h-full w-full touch-manipulation rounded-xl p-1 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Widget item={item} context={context} />
      </Link>
      {isEditing && (
        <button
          type="button"
          aria-label={`Hide ${said.name}`}
          onClick={onHide}
          className="absolute -top-1.5 -left-1.5 flex size-7 items-center justify-center rounded-full bg-muted text-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 in-data-photo:bg-black/55 in-data-photo:backdrop-blur-md"
        >
          <Minus className="size-4" strokeWidth={3} />
        </button>
      )}
      <DropdownMenu open={isEditing && isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuContent
          align="center"
          anchor={link}
          ref={menu}
          finalFocus={() => !isFocusTaken(menu.current) && link.current}
          aria-label={`Arrange ${said.name}`}
        >
          {!isFixed &&
            type &&
            type.sizes.length > 1 &&
            type.sizes.map((each) => (
              <DropdownMenuItem key={each} onClick={() => onResize(each)}>
                <SizeIcon size={each} /> {SIZE_NAMES[each]}
                {each === size && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          {!isFixed && (
            <>
              <DropdownMenuItem disabled={!onEarlier} onClick={onEarlier}>
                <ArrowLeft /> Move earlier
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!onLater} onClick={onLater}>
                <ArrowRight /> Move later
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem onClick={onHide}>
            <EyeOff /> Hide
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
