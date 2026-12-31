import { startTransition, useOptimistic, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'

interface SearchFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  /** Enter does this, such as opening the first result, in place of putting the keyboard away. */
  onEnter?: () => void
  /** Something else narrowing the search, shown in the field with a way to remove it. */
  chip?: { label: string; onRemove: () => void } | false
}

export function SearchField({ label, value, onChange, onEnter, chip }: SearchFieldProps) {
  // A search kept in the address comes back only when the router has drawn the whole page again. Until then React would
  // put the field back to what it held, and the next letter would take this one's place.
  const [typed, setTyped] = useOptimistic(value)
  const change = (next: string) => {
    startTransition(() => setTyped(next))
    onChange(next)
  }
  const input = useRef<HTMLInputElement>(null)
  // Backspace in an empty field picks the chip, and again removes it, like a tag in a mail's To field.
  const [isChipPicked, setIsChipPicked] = useState(false)
  return (
    <InputGroup>
      <InputGroupAddon className="pl-4">
        <Search className="size-5" />
      </InputGroupAddon>
      {chip && (
        <InputGroupAddon className="pl-1">
          <span
            data-picked={isChipPicked || undefined}
            className="flex max-w-48 items-center gap-1 rounded-full bg-primary/10 py-1 pr-1 pl-3 text-sm text-primary in-focus-within:data-picked:bg-primary in-focus-within:data-picked:text-primary-foreground"
          >
            <span className="truncate">{chip.label}</span>
            <button
              type="button"
              aria-label={`Remove filter: ${chip.label}`}
              title={`Remove filter: ${chip.label}`}
              className="flex size-6 flex-none items-center justify-center rounded-full hover:bg-primary/15"
              onClick={() => {
                setIsChipPicked(false)
                chip.onRemove()
              }}
            >
              <X className="size-4" />
            </button>
          </span>
        </InputGroupAddon>
      )}
      <InputGroupInput
        ref={input}
        className="text-base"
        placeholder="Search"
        aria-label={label}
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        value={typed}
        onChange={(event) => change(event.target.value)}
        // Coming back to the field starts over. Leaving it re-renders nothing, so a tap on another control isn't lost.
        onFocus={() => isChipPicked && setIsChipPicked(false)}
        onKeyDown={(event) => {
          const { selectionStart, selectionEnd } = event.currentTarget
          if (chip && event.key === 'Backspace' && selectionStart === 0 && selectionEnd === 0) {
            event.preventDefault()
            if (isChipPicked) chip.onRemove()
            setIsChipPicked(!isChipPicked)
            return
          }
          setIsChipPicked(false)
          // Enter puts the on-screen keyboard away. Results are already showing.
          if (event.key === 'Enter') (onEnter ?? (() => event.currentTarget.blur()))()
          if (event.key === 'Escape') change('')
        }}
      />
      {typed && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-sm"
            aria-label="Clear search"
            className="size-9 rounded-full"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            <X className="size-5" />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
