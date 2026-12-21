import { useRef } from 'react'
import { Search, X } from 'lucide-react'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'

interface SearchFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  /** Something else narrowing the search, shown in the field with a way to remove it. */
  chip?: { label: string; onRemove: () => void } | false
}

export function SearchField({ label, value, onChange, chip }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <InputGroup>
      <InputGroupAddon className="pl-4">
        <Search className="size-5" />
      </InputGroupAddon>
      {chip && (
        <InputGroupAddon className="pl-1">
          <span className="flex max-w-48 items-center gap-1 rounded-full bg-primary/10 py-1 pr-1 pl-3 text-sm text-primary">
            <span className="truncate">{chip.label}</span>
            <button
              type="button"
              aria-label={`Stop showing only ${chip.label}`}
              className="flex size-6 flex-none items-center justify-center rounded-full hover:bg-primary/15"
              onClick={chip.onRemove}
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
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // Enter puts the on-screen keyboard away. Results are already showing.
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') onChange('')
        }}
      />
      {value && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-sm"
            aria-label="Clear search"
            className="size-9 rounded-full"
            onClick={() => {
              onChange('')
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
