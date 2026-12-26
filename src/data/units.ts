/** How the server says a value should be shown, from its unit preferences. The value itself is always in SI units. */
export interface DisplayUnits {
  category?: string
  targetUnit?: string
  formula?: string
  /** Converts back to the unit it's stored in. */
  inverseFormula?: string
  symbol?: string
  /** Such as "0.0" for one decimal place. */
  displayFormat?: string
  /** What is stored for this one value, where the rest comes from the unit preferences. Older servers leave it out. */
  override?: { targetUnit?: string; displayFormat?: string }
}

/**
 * Whether someone chose this number of decimals, for the value or in the unit preferences. The server's own presets
 * show every angle with one, so that counts only when it is stored for the value, or the server can't say. `stock` is
 * what those presets have for another kind of unit.
 */
export const isFormatChosen = ({ displayFormat, override }: DisplayUnits, stock = /^0?\.0$/) =>
  typeof displayFormat === 'string' && (!stock.test(displayFormat) || !override || override.displayFormat !== undefined)

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'value' }
  | { kind: 'unary'; arg: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; arg: Node }

const FUNCTIONS: Record<string, (x: number) => number> = { exp: Math.exp, log: Math.log, log10: Math.log10 }
const MAX_LENGTH = 256

/**
 * Reads a formula the way the server allows them: numbers, `value`, + - * / ^, brackets, and exp, log and log10. Anything
 * else is refused rather than run, because preferences can hold formulas anyone with access wrote.
 */
export function parseFormula(formula: string): Node | null {
  if (formula.length > MAX_LENGTH) return null
  const tokens = formula.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[a-z_][a-z0-9_]*|[-+*/^()]|\S/gi) ?? []
  let at = 0
  const peek = () => tokens[at]
  const take = () => tokens[at++]

  // Lowest to highest: + -, then * /, then unary minus, then ^ (right to left), then atoms.
  function sum(): Node {
    let left = product()
    while (peek() === '+' || peek() === '-') left = { kind: 'binary', op: take()!, left, right: product() }
    return left
  }
  function product(): Node {
    let left = unary()
    while (peek() === '*' || peek() === '/') left = { kind: 'binary', op: take()!, left, right: unary() }
    return left
  }
  function unary(): Node {
    if (peek() === '-') {
      take()
      return { kind: 'unary', arg: unary() }
    }
    if (peek() === '+') take()
    return power()
  }
  function power(): Node {
    const base = atom()
    if (peek() !== '^') return base
    take()
    return { kind: 'binary', op: '^', left: base, right: unary() }
  }
  function atom(): Node {
    const token = take()
    if (token === undefined) throw new Error('Unexpected end')
    if (token === '(') {
      const inner = sum()
      if (take() !== ')') throw new Error('Missing )')
      return inner
    }
    if (/^[\d.]/.test(token)) return { kind: 'number', value: Number(token) }
    if (token === 'value') return { kind: 'value' }
    if (Object.hasOwn(FUNCTIONS, token) && peek() === '(') {
      take()
      const arg = sum()
      if (take() !== ')') throw new Error('Missing )')
      return { kind: 'call', name: token, arg }
    }
    throw new Error(`Not allowed: ${token}`)
  }

  try {
    const node = sum()
    return at === tokens.length ? node : null
  } catch {
    return null
  }
}

function run(node: Node, value: number): number {
  switch (node.kind) {
    case 'number':
      return node.value
    case 'value':
      return value
    case 'unary':
      return -run(node.arg, value)
    case 'call':
      return FUNCTIONS[node.name]!(run(node.arg, value))
    case 'binary': {
      const a = run(node.left, value)
      const b = run(node.right, value)
      if (node.op === '+') return a + b
      if (node.op === '-') return a - b
      if (node.op === '*') return a * b
      if (node.op === '/') return a / b
      return a ** b
    }
  }
}

const parsed = new Map<string, Node | null>()

function nodeOf(formula: string) {
  if (!parsed.has(formula)) parsed.set(formula, parseFormula(formula))
  return parsed.get(formula)
}

/** Converts an SI value for display, or gives nothing when the formula can't be used. */
export function convert(value: number, formula: string): number | undefined {
  // Signal K stores whatever it is given.
  if (typeof formula !== 'string') return undefined
  const node = nodeOf(formula)
  if (!node) return undefined
  const result = run(node, value)
  return Number.isFinite(result) ? result : undefined
}

const DURATION = /^formatDuration(\w+)\(\s*value\s*\)$/

const LONGEST_DURATION = 1e12

/** Seconds as the server's duration formats show them, or nothing when there are too many to be a duration. */
export function formatDuration(seconds: number, style: string): string | undefined {
  if (!(Math.abs(seconds) < LONGEST_DURATION)) return undefined
  const sign = seconds < 0 ? '-' : ''
  let rest = Math.abs(seconds)
  let ms = Math.round((rest % 1) * 1000)
  rest = Math.floor(rest)
  if (ms === 1000 && style.endsWith('Millis')) {
    rest += 1
    ms = 0
  }
  const d = Math.floor(rest / 86400)
  const h = Math.floor((rest % 86400) / 3600)
  const m = Math.floor((rest % 3600) / 60)
  const s = rest % 60
  const two = (n: number) => String(n).padStart(2, '0')
  const millis = `.${String(ms).padStart(3, '0')}`
  switch (style) {
    case 'DHMS':
      return `${sign}${d}d ${two(h)}:${two(m)}:${two(s)}`
    case 'MS':
      return `${sign}${two(Math.floor(rest / 60))}:${two(s)}`
    case 'MSMillis':
      return `${sign}${two(Math.floor(rest / 60))}:${two(s)}${millis}`
    case 'HMSMillis':
      return `${sign}${two(Math.floor(rest / 3600))}:${two(m)}:${two(s)}${millis}`
    case 'Verbose':
      return sign + ([d && `${d} d`, h && `${h} h`, m && `${m} min`, `${s} s`].filter(Boolean).join(' ') || '0 s')
    case 'Compact':
      return sign + (d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`)
    default:
      return `${sign}${two(Math.floor(rest / 3600))}:${two(m)}:${two(s)}`
  }
}

/** The most toFixed allows. */
const MOST_DECIMALS = 100

/** An imported preset can hold anything as its format. */
export const decimalsOf = (format?: unknown) => {
  if (typeof format !== 'string') return undefined
  const match = format.match(/\.(0+)/)
  return match ? Math.min(match[1]!.length, MOST_DECIMALS) : format ? 0 : undefined
}

/**
 * A number and its unit apart, for where they are set in different sizes. `decimals` overrides what the preferences
 * ask for.
 */
export function numberParts(
  value: number,
  display?: DisplayUnits,
  siUnits?: string,
  decimals?: number
): { text: string; unit?: string } {
  const style = typeof display?.formula === 'string' ? display.formula.match(DURATION)?.[1] : undefined
  // A duration too long to tell is shown as the number it is.
  const duration = style && formatDuration(value, style)
  if (duration) return { text: duration }
  const converted = display?.formula ? convert(value, display.formula) : undefined
  if (converted !== undefined)
    return {
      text: converted.toFixed(decimals ?? decimalsOf(display?.displayFormat) ?? defaultDecimals(converted)),
      unit: display?.symbol
    }
  return {
    text: decimals === undefined ? String(Number(value.toPrecision(6))) : value.toFixed(decimals),
    unit: siUnits
  }
}

/** The unit a number would have beside it, for where there is no number to show. A duration has its units within it. */
export function unitOf(display?: DisplayUnits, siUnits?: string): string | undefined {
  if (typeof display?.formula !== 'string') return siUnits
  if (DURATION.test(display.formula)) return undefined
  return nodeOf(display.formula) ? display.symbol : siUnits
}

/** A number in the units the server's preferences ask for, or in SI units when they can't be used. */
export function formatNumber(value: number, display?: DisplayUnits, siUnits?: string): string {
  const { text, unit } = numberParts(value, display, siUnits)
  return withUnit(text, unit)
}

const defaultDecimals = (n: number) => (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2)

/** A degree or percent sign sits against the number, and any other unit after a space. */
export const withUnit = (text: string, unit?: string) =>
  !unit
    ? text
    : unit === '°' || unit === 'deg' || unit === '%'
      ? `${text}${unit === 'deg' ? '°' : unit}`
      : `${text} ${unit}`
