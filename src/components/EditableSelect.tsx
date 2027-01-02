import { useState } from 'react'
import { BARE } from '@/components/Line'
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem } from '@/components/ui/combobox'

interface EditableSelectProps {
  id: string
  /** The choice in force while nothing is written. */
  value: string
  options: [value: string, title: string][]
  /** Someone's own words, which stand in place of a choice. */
  text: string
  onChoose: (value: string) => void
  onWrite: (text: string) => void
}

/** A select in a row whose text can be written over: choosing from the list and typing both answer it. */
export function EditableSelect({ id, value, options, text, onChoose, onWrite }: EditableSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Combobox
      items={options.map(([option, title]) => ({ value: option, label: title }))}
      // Whatever is written, the list still offers every choice.
      filter={null}
      // What is open on top takes the next press outside it.
      modal
      value={text ? null : (options.find(([option]) => option === value)?.[0] ?? null)}
      onValueChange={(next, details) => {
        // Escape with the list closed is for the sheet around the field, and clears nothing here.
        if (details.reason === 'escape-key') details.allowPropagation()
        if (details.reason === 'item-press' && next !== null) onChoose(next)
      }}
      inputValue={text}
      onInputValueChange={(next, details) => {
        // Choosing from the list puts the choice's title here too, and that is nobody's own words.
        if (details.reason !== 'input-change') return
        setIsOpen(false)
        onWrite(next)
      }}
      open={isOpen}
      // Someone who is typing has no use for a list over the rest of the form.
      onOpenChange={(open, details) => setIsOpen(open && details.reason !== 'input-change')}
    >
      {/* The choice is the placeholder, so typing starts a name instead of editing the word "Automatic". */}
      <ComboboxInput
        id={id}
        placeholder={options.find(([option]) => option === value)?.[1]}
        className={BARE}
        aria-autocomplete="none"
        // The library turns these off for a search, and here people write words.
        autoCapitalize="sentences"
        autoCorrect="on"
        spellCheck
      />
      <ComboboxContent align="end" className="w-auto min-w-56">
        {options.map(([option, title]) => (
          <ComboboxItem key={option} value={option}>
            {title}
          </ComboboxItem>
        ))}
      </ComboboxContent>
    </Combobox>
  )
}
