/** Characters of Roboto Flex by how wide they are, as a share of their size. Any other is as wide as a digit. */
const WIDTHS: Record<string, number> = Object.fromEntries(
  (
    [
      [0.25, ' iIjl'],
      [0.3, '.,:/f'],
      [0.35, '-rt°²³'],
      [0.5, 'ckvxyz'],
      [0.53, '−'],
      [0.65, 'ACDGHKNOQRUV'],
      [0.8, 'w'],
      [0.9, 'mMW%'],
      [1, '—']
    ] as const
  ).flatMap(([width, characters]) => [...characters].map((character) => [character, width]))
)
const DIGIT_ADVANCE = 0.565
/** Numbers are set a little closer than the font has them. */
const TIGHTER = 0.025

/** How wide a word or a unit is, as a share of its size. */
export const wordWidth = (text: string) =>
  [...text].reduce((sum, character) => sum + (WIDTHS[character] ?? DIGIT_ADVANCE), 0)
/** How wide a number is, as a share of its size. */
export const numberWidth = (text: string) => wordWidth(text) - TIGHTER * [...text].length

export const DIGIT = numberWidth('0')
export const MINUS = numberWidth('−')
/** The room of the chevrons beside a number, one on each side. */
export const CHEVRONS = 1.2

/** How tall a digit is, and how far its foot is from the top of a line that is as tall as its size. */
export const CAP = 0.711
export const BASELINE = 0.842
