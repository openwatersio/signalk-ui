/** How wide the copy is, in pixels. A blur leaves nothing finer to keep. */
const WIDTH = 96
/** How far the blur reaches, in pixels of the copy: about 32 on a tablet's screen. */
const SPREAD = 2.6

const REACH = Math.ceil(SPREAD * 3)
const WEIGHTS = Array.from({ length: REACH * 2 + 1 }, (_, index) =>
  Math.exp(-((index - REACH) ** 2) / (2 * SPREAD ** 2))
)
const TOTAL = WEIGHTS.reduce((sum, weight) => sum + weight, 0)

/**
 * Blurs red, green, blue and alpha pixels along each row, and turns the picture on its side, so doing it twice blurs
 * both ways. Past an edge, the pixel at the edge counts again, so a picture is as strong along its edges as inside.
 */
export function blurAcross(from: ArrayLike<number>, width: number, height: number) {
  const to = new Float32Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let channel = 0; channel < 4; channel++) {
        let sum = 0
        for (let step = -REACH; step <= REACH; step++) {
          const near = Math.min(width - 1, Math.max(0, x + step))
          sum += from[(y * width + near) * 4 + channel]! * WEIGHTS[step + REACH]!
        }
        to[(x * height + y) * 4 + channel] = sum / TOTAL
      }
  return to
}

/**
 * Draws a small blurred copy of a photo that has loaded, for the page to stretch over the screen. False where it can't:
 * a photo from another site, as on the demo, can be shown but not read.
 */
export function drawSoft(image: HTMLImageElement, canvas: HTMLCanvasElement) {
  const { naturalWidth, naturalHeight } = image
  if (!naturalWidth || !naturalHeight) return false
  canvas.width = WIDTH
  canvas.height = Math.max(1, Math.round((WIDTH * naturalHeight) / naturalWidth))
  const { width, height } = canvas
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!context) return false
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  try {
    const pixels = context.getImageData(0, 0, width, height)
    pixels.data.set(blurAcross(blurAcross(pixels.data, width, height), height, width))
    context.putImageData(pixels, 0, 0)
    return true
  } catch {
    return false
  }
}
