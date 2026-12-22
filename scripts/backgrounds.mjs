// Builds the list of Home's background photos, plugin/backgrounds.json, from Pexels.
//
//   node scripts/backgrounds.mjs gather           search Pexels, measure each candidate, and lay out sheets to review
//   node scripts/backgrounds.mjs build <choices>  write the list from the candidates a review chose and tagged
//
// `gather` needs PEXELS_API_KEY, in the environment or in .env.local, and ffmpeg. Only the list is kept in the
// repository: Pexels doesn't allow handing its files on, so each boat fetches the photos it shows.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const work = path.join(root, '.signalk/backgrounds')
const thumbs = path.join(work, 'thumbs')
const sheets = path.join(work, 'sheets')
const candidatesFile = path.join(work, 'candidates.json')
// The ids of candidates a review has already seen, as a JSON list, so a later run lays out only new ones.
const reviewedFile = path.join(work, 'reviewed.json')

// What to search for. Search only finds candidates: what a photo shows is decided by looking at it.
const QUERIES = [
  'calm sea sunrise',
  'glassy sea reflection',
  'sailboat anchored turquoise water',
  'tropical lagoon aerial',
  'sailboats anchored bay',
  'ocean horizon clear sky',
  'sea sunset golden hour',
  'sailing yacht sunset',
  'sailing yacht open ocean',
  'sailboat heeling wind',
  'overcast sea',
  'grey sea clouds',
  'foggy sea',
  'fog harbor boats',
  'misty coast morning',
  'rain over sea',
  'storm clouds ocean',
  'stormy sea waves',
  'rough sea whitecaps',
  'big ocean waves',
  'open ocean swell',
  'night sea stars',
  'milky way over ocean',
  'full moon over sea',
  'moonlight ocean night',
  'sea blue hour dusk',
  'dawn sea horizon',
  'harbor at night boats',
  'quiet harbor boats morning',
  'fjord water mountains',
  'rocky coast cold sea',
  'iceberg sea',
  'calm lake morning mist',
  'coral reef aerial',
  'sandbar aerial ocean',
  'low tide sand flats',
  'dolphins ocean',
  'seabirds over ocean',
  'lighthouse stormy sea',
  'island coast aerial sea',
  'night ocean dark',
  'starry sky sea coast',
  'moon reflection water night',
  'moonrise ocean',
  'night harbor lights reflection',
  'sailboat at night',
  'anchorage night stars',
  'bioluminescence sea',
  'aurora over sea',
  'northern lights fjord',
  'lighthouse night',
  'dark sea twilight',
  'ocean after sunset',
  'deep blue hour coast',
  'rain sea storm',
  'rain on water',
  'rain squall ocean',
  'rain clouds sea horizon',
  'rainbow over sea',
  'rainy harbor',
  'drizzle coast grey',
  'dark clouds over sea',
  'thunderstorm over ocean',
  'lightning over sea',
  'squall line sea',
  'waterspout sea',
  'gale sea spray',
  'waves crashing rocks storm',
  'storm surf coast',
  'stormy sky sailboat',
  'caribbean sea turquoise',
  'bahamas aerial water',
  'maldives lagoon',
  'french polynesia lagoon',
  'tropical island sailboat',
  'palm island turquoise sea',
  'caribbean anchorage catamaran',
  'white sand cay aerial',
  'tropical reef shallow water',
  'whitsundays aerial',
  'seychelles sea',
  'fiji lagoon',
  'tropical sunset sea',
  'tropical beach calm morning sea',
  'mangrove lagoon',
  'sailboat sailing blue sea',
  'yacht sailing aerial',
  'sailing regatta sea',
  'spinnaker sailing',
  'catamaran sailing',
  'sailboat on horizon',
  'sailboat sunset silhouette',
  'sailboat fog',
  'sailing boat storm',
  'classic sailing yacht',
  'tall ship at sea',
  'motor yacht cruising sea',
  'boat wake aerial',
  'wake behind boat',
  'fishing boat at sea',
  'fishing boat dawn',
  'trawler sea',
  'boat anchored cove',
  'sailboat moored bay',
  'boats on mooring buoys',
  'anchored yacht aerial',
  'boat at dock sunrise',
  'small harbor village boats',
  'fishing harbor morning',
  'wooden dock calm water',
  'mediterranean cove boat',
  'greek island sea',
  'croatia coast sailing',
  'amalfi coast sea',
  'turkey bay sailboat',
  'norway fjord boat',
  'lofoten sea',
  'scotland sea loch',
  'iceland coast sea',
  'greenland sea ice',
  'alaska sea mountains',
  'patagonia fjord',
  'antarctica sea',
  'arctic ocean',
  'british columbia coast',
  'maine coast fog',
  'pacific northwest sound',
  'new zealand sound water',
  'baltic sea coast',
  'archipelago islands aerial',
  'sea cliffs aerial',
  'rocky island sea',
  'sea stacks coast',
  'ocean from above',
  'open sea waves aerial',
  'deep blue ocean texture',
  'ocean swell horizon',
  'sea horizon clouds',
  'cumulus clouds over ocean',
  'trade wind clouds sea',
  'sea haze horizon',
  'sunrise over ocean',
  'sunset over ocean clouds',
  'golden hour coast',
  'pink sunrise sea',
  'red sunset sea',
  'sun rays over sea',
  'morning mist sea',
  'sea fog bank',
  'foggy lighthouse',
  'foggy morning lake boat',
  'misty fjord',
  'calm bay reflection',
  'mirror lake mountains',
  'still water dawn',
  'lake sailboat',
  'river boat morning',
  'canal boat',
  'great lakes shore',
  'estuary aerial',
  'tidal flats aerial',
  'low tide boats',
  'sandbank sea',
  'whale ocean',
  'whale tail sea',
  'sea turtle surface',
  'pelicans sea',
  'gulls over waves',
  'albatross ocean',
  'winter sea coast',
  'snowy harbor',
  'sea ice coast',
  'autumn lake boat',
  'buoy sea',
  'channel marker sea',
  'bridge over bay fog'
]
const PER_QUERY = 30
// A photo has to fill a laptop screen at twice the density, and be wide, not tall.
const MIN_WIDTH = 3000
const SHAPE = [1.3, 2.4]
const SHEET = { columns: 4, rows: 4, width: 320, height: 200 }

const key = () => {
  if (process.env.PEXELS_API_KEY) return process.env.PEXELS_API_KEY
  for (const dir of [root, process.cwd()]) {
    const file = path.join(dir, '.env.local')
    const line = fs.existsSync(file) && /^PEXELS_API_KEY=(.+)$/m.exec(fs.readFileSync(file, 'utf8'))
    if (line) return line[1].trim().replace(/^["']|["']$/g, '')
  }
  throw new Error('Set PEXELS_API_KEY, in the environment or in .env.local.')
}

async function search(query) {
  const url = `https://api.pexels.com/v1/search?orientation=landscape&size=large&per_page=${PER_QUERY}&query=${encodeURIComponent(query)}`
  const response = await fetch(url, { headers: { Authorization: key() } })
  // Pexels allows a couple of hundred searches an hour.
  if (response.status === 429) throw new Error('Pexels has had enough searches for this hour. Run it again later.')
  if (!response.ok) throw new Error(`Pexels answered ${response.status} for "${query}"`)
  return (await response.json()).photos
}

/** How bright a picture is, from 0 for black to 1 for white: all of it, and the top third where the apps sit. */
function measure(file) {
  const [width, height] = [48, 30]
  const gray = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', `scale=${width}:${height},format=gray`, '-f', 'rawvideo', '-'],
    { maxBuffer: 1 << 20 }
  )
  const mean = (pixels) => pixels.reduce((sum, value) => sum + value, 0) / pixels.length / 255
  const round = (value) => Math.round(value * 1000) / 1000
  return { brightness: round(mean(gray)), topBrightness: round(mean(gray.subarray(0, (width * height) / 3))) }
}

/** Lays pictures out in a grid, each cropped to the same shape. */
function sheet(files, to) {
  const { columns, width, height } = SHEET
  const inputs = files.flatMap((file) => ['-i', file])
  const scaled = files
    .map(
      (_, index) =>
        `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[v${index}]`
    )
    .join(';')
  const layout = files.map((_, index) => `${(index % columns) * width}_${Math.floor(index / columns) * height}`)
  const stack =
    files.length > 1
      ? `${files.map((_, index) => `[v${index}]`).join('')}xstack=inputs=${files.length}:layout=${layout.join('|')}:fill=black`
      : '[v0]copy'
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${scaled};${stack}`, '-q:v', '3', to])
}

async function gather() {
  fs.mkdirSync(thumbs, { recursive: true })
  fs.rmSync(sheets, { recursive: true, force: true })
  fs.mkdirSync(sheets, { recursive: true })
  const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [])
  const found = new Map(read(candidatesFile).map((each) => [each.id, each]))
  const reviewed = new Set(read(reviewedFile))
  for (const query of QUERIES) {
    for (const photo of await search(query)) {
      const shape = photo.width / photo.height
      if (photo.width < MIN_WIDTH || shape < SHAPE[0] || shape > SHAPE[1] || found.has(photo.id)) continue
      found.set(photo.id, {
        id: photo.id,
        query,
        src: photo.src.original,
        thumb: photo.src.medium,
        color: photo.avg_color,
        by: photo.photographer,
        url: photo.url,
        alt: photo.alt
      })
    }
    console.log(`${query}: ${found.size} so far`)
  }
  const candidates = [...found.values()]
  for (const candidate of candidates) {
    const file = path.join(thumbs, `${candidate.id}.jpg`)
    if (!fs.existsSync(file)) {
      const response = await fetch(candidate.thumb)
      if (!response.ok) throw new Error(`Pexels answered ${response.status} for photo ${candidate.id}`)
      fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()))
    }
    if (candidate.brightness === undefined) Object.assign(candidate, measure(file))
  }
  fs.writeFileSync(candidatesFile, JSON.stringify(candidates, null, 2))
  // Sheets of sixteen, read left to right and top to bottom, each with a list of what is where.
  const each = SHEET.columns * SHEET.rows
  const fresh = candidates.filter((candidate) => !reviewed.has(candidate.id))
  for (let start = 0; start < fresh.length; start += each) {
    const group = fresh.slice(start, start + each)
    const name = String(start / each + 1).padStart(3, '0')
    sheet(
      group.map((candidate) => path.join(thumbs, `${candidate.id}.jpg`)),
      path.join(sheets, `${name}.jpg`)
    )
    const lines = group.map(
      (candidate, index) =>
        `row ${Math.floor(index / SHEET.columns) + 1}, column ${(index % SHEET.columns) + 1}: id ${candidate.id}, brightness ${candidate.brightness}, searched "${candidate.query}"`
    )
    fs.writeFileSync(path.join(sheets, `${name}.txt`), lines.join('\n') + '\n')
  }
  console.log(`${candidates.length} candidates, ${fresh.length} of them to review, in ${sheets}`)
}

// What each part of a scene can be, as src/home/backgrounds.ts reads them.
const SCENES = {
  sky: ['clear', 'cloud', 'overcast', 'rain', 'storm', 'fog'],
  light: ['dawn', 'day', 'golden', 'dusk', 'night'],
  sea: ['glassy', 'calm', 'breezy', 'heavy'],
  activity: ['anchored', 'docked', 'sailing', 'motoring', 'none'],
  setting: ['ocean', 'coast', 'tropical', 'highlatitude', 'harbor', 'inland'],
  moon: ['full', 'stars', 'none']
}

/** `choices` is a JSON list of `{ id, sky, light, sea, activity, setting, moon }`, one for each photo to keep. */
function build(choicesFile) {
  const candidates = new Map(JSON.parse(fs.readFileSync(candidatesFile, 'utf8')).map((each) => [each.id, each]))
  const photos = JSON.parse(fs.readFileSync(choicesFile, 'utf8')).map(({ id, ...tags }) => {
    const { src, color, by, url, brightness } = candidates.get(id) ?? {}
    if (!src) throw new Error(`Photo ${id} is not among the candidates.`)
    for (const [axis, values] of Object.entries(SCENES))
      if (!values.includes(tags[axis])) throw new Error(`Photo ${id} has ${axis} "${tags[axis]}".`)
    return { id, ...tags, brightness, color, by, url, src }
  })
  if (new Set(photos.map((photo) => photo.id)).size !== photos.length) throw new Error('A photo is chosen twice.')
  photos.sort((a, b) => a.id - b.id)
  const to = path.join(root, 'plugin/backgrounds.json')
  fs.writeFileSync(to, JSON.stringify(photos, null, 2) + '\n')
  console.log(`${photos.length} photos in ${to}`)
}

const [command, argument] = process.argv.slice(2)
if (command === 'gather') await gather()
else if (command === 'build' && argument) build(argument)
else {
  console.error('Usage: node scripts/backgrounds.mjs gather | build <choices.json>')
  process.exit(1)
}
