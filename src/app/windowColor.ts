/** A color as red, green and blue, each from 0 to 255. */
export type Rgb = readonly [number, number, number]

export const parse = (hex: string): Rgb => {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export const toHex = (color: Rgb) => `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`

/** A color partway from one to another, from 0 for the first to 1 for the second. */
export const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  [0, 1, 2].map((part) => from[part]! + (to[part]! - from[part]!) * share) as unknown as Rgb

const BLACK: Rgb = [0, 0, 0]

/** A color as it shows through black of the given opacity, from 0 to 1. */
export const shade = (color: Rgb, black: number) => mix(color, BLACK, black)

/** How bright a color looks, from 0 for black to 1 for white, as WCAG measures it for contrast. */
export const luminance = (color: Rgb) => {
  const [red, green, blue] = color.map((part) => {
    const share = part / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}

// The brightest a color may be under white words for them to read. A contrast of 4.5 to 1 allows 0.18; the rest is
// room for what the estimate misses, such as the black over a photo thinning just below its top edge.
const READABLE = 0.15

/** How much black to lay over a color before white words on it can be read, from 0 to 1. */
export const scrimFor = (color: Rgb) => {
  const brightness = luminance(color)
  // Black at an opacity scales each part of the color, and brightness follows at a power of about 2.2.
  return brightness <= READABLE ? 0 : 1 - (READABLE / brightness) ** (1 / 2.2)
}

// How much of a photo's height counts as its top edge: about what a phone's status bar covers.
const EDGE = 0.07

/** The top of a photo: its average color, and its brightest part, which is where words are hardest to read. */
export interface Top {
  average: Rgb
  brightest: Rgb
}

const COLUMNS = 16
const ROWS = 2

/**
 * The colors along the top of a photo, as far as a box it covers shows it. A photo is cropped to fill the box, so
 * what is at the top depends on the box's shape. `zoom` is how much larger than that it is drawn, from the middle. Nothing for a photo that hasn't loaded or can't be read.
 */
export function topOf(image: HTMLImageElement, width: number, height: number, zoom = 1): Top | undefined {
  const { naturalWidth, naturalHeight } = image
  if (!image.complete || !naturalWidth || !naturalHeight || !width || !height) return undefined
  const scale = Math.max(width / naturalWidth, height / naturalHeight) * zoom
  const [shownWidth, shownHeight] = [width / scale, height / scale]
  const canvas = document.createElement('canvas')
  canvas.width = COLUMNS
  canvas.height = ROWS
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined
  try {
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      image,
      (naturalWidth - shownWidth) / 2,
      (naturalHeight - shownHeight) / 2,
      shownWidth,
      shownHeight * EDGE,
      0,
      0,
      canvas.width,
      canvas.height
    )
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    return summarize(data)
  } catch {
    // A photo from somewhere else can be drawn but not read.
    return undefined
  }
}

/** The average and the brightest column of the pixels drawn from the top of a photo. */
export function summarize(data: ArrayLike<number>): Top {
  const columns = Array.from({ length: COLUMNS }, (_, column) => {
    const sum = [0, 0, 0]
    for (let row = 0; row < ROWS; row++)
      for (const part of [0, 1, 2]) sum[part]! += data[(row * COLUMNS + column) * 4 + part]!
    return sum.map((part) => part / ROWS) as unknown as Rgb
  })
  const average = [0, 1, 2].map(
    (part) => columns.reduce((sum, column) => sum + column[part]!, 0) / COLUMNS
  ) as unknown as Rgb
  const brightest = columns.reduce((found, column) => (luminance(column) > luminance(found) ? column : found))
  return { average, brightest }
}
