import { useRef } from 'react'
import { Search, X } from 'lucide-react'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'

interface SearchFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  /** Enter does this, such as opening the first result, in place of putting the keyboard away. */
  onEnter?: () => void
}

export function SearchField({ label, value, onChange, onEnter }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <InputGroup>
      <InputGroupAddon className="pl-4">
        <Search className="size-5" />
      </InputGroupAddon>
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
          if (event.key === 'Enter') (onEnter ?? (() => event.currentTarget.blur()))()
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
