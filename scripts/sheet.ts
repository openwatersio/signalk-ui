import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { chromium } from '@playwright/test'

const WIDTHS = { phone: 200, tablet: 560, wide: 640 }
/** More rows than this make a picture too tall to read. */
const ROWS = 5

/** Puts the pictures from `npm run screens` on sheets, with a row for each screen and a column for each width. */
export default async function sheet() {
  const { out, started } = JSON.parse(process.env.SCREENS!) as { out: string; started: number }
  // The folder can also have pictures from an earlier run.
  const files = readdirSync(out).filter(
    (file) => /^\d+-.*\.(phone|tablet|wide)\.png$/.test(file) && statSync(`${out}/${file}`).mtimeMs >= started
  )
  const names = [...new Set(files.map((file) => file.replace(/\.\w+\.png$/, '')))].sort()
  const picture = (name: string, width: keyof typeof WIDTHS) => {
    const file = `${name}.${width}.png`
    if (!files.includes(file)) return `<div style="width:${WIDTHS[width]}px">No picture</div>`
    return `<img width="${WIDTHS[width]}" src="data:image/png;base64,${readFileSync(`${out}/${file}`, 'base64')}">`
  }
  // An earlier run's sheets would look like part of this one.
  for (const file of readdirSync(out)) if (/^sheet-\d+\.png$/.test(file)) rmSync(`${out}/${file}`)
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1480, height: 100 } })
    for (let start = 0; start < names.length; start += ROWS) {
      const rows = names.slice(start, start + ROWS).map(
        (name) =>
          `<h2>${name}</h2><div class="row">${Object.keys(WIDTHS)
            .map((width) => picture(name, width as keyof typeof WIDTHS))
            .join('')}</div>`
      )
      await page.setContent(
        `<style>body{margin:16px;font:14px sans-serif;background:#888}h2{font-size:16px;margin:16px 0 8px}.row{display:flex;gap:16px;align-items:start}</style>${rows.join('')}`
      )
      const path = `${out}/sheet-${start / ROWS + 1}.png`
      await page.screenshot({ path, fullPage: true })
      console.log(path)
    }
  } finally {
    await browser.close()
  }
}
