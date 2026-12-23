import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

// Each checkout of the repository gets its own ports for the browser tests, so test runs in different worktrees at the same time don't collide or reuse each other's servers.
// Each port moves within its own block of SLOTS ports, and the blocks don't overlap, so no two ports in any two slots or workers are the same.
const SLOTS = 100
const root = path.resolve(import.meta.dirname, '..')

function slot() {
  const pinned = process.env.E2E_PORT_SLOT
  if (pinned !== undefined) {
    const n = Number(pinned)
    if (!Number.isInteger(n) || n < 0 || n >= SLOTS)
      throw new Error(`E2E_PORT_SLOT must be a whole number from 0 to ${SLOTS - 1}`)
    return n
  }
  if (process.env.CI) return 0
  return claimed() ?? 1 + (createHash('sha256').update(root).digest().readUInt32BE(0) % (SLOTS - 1))
}

// A hash of the path can give two checkouts the same slot, so each checkout claims a free one in the git folder its worktrees share, and keeps it.
// Each claim is a file named for the slot, holding the checkout's path. Creating it fails if it exists, so two first runs can't take the same slot.
function claimed() {
  let dir
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
    dir = path.join(common, 'e2e-port-slots')
    fs.mkdirSync(dir, { recursive: true })
  } catch {
    return undefined
  }
  const owners = new Map<number, string>()
  for (const name of fs.readdirSync(dir)) owners.set(Number(name), fs.readFileSync(path.join(dir, name), 'utf8'))
  for (const [n, owner] of owners) if (owner === root) return n
  // Slot 0 is left for CI, and for branches whose config still has fixed ports, which are the same as its ports.
  for (let n = 1; n < SLOTS; n++) {
    const owner = owners.get(n)
    // A slot whose checkout is gone is free again.
    if (owner !== undefined && fs.existsSync(owner)) continue
    if (owner !== undefined) fs.rmSync(path.join(dir, String(n)), { force: true })
    try {
      fs.writeFileSync(path.join(dir, String(n)), root, { flag: 'wx' })
      return n
    } catch {
      // Another checkout claimed it first.
      if (fs.readFileSync(path.join(dir, String(n)), 'utf8') === root) return n
    }
  }
  return undefined
}

export const SLOT = slot()

/** Which of the workers running at the same time this process is, from 0. It's 0 outside a worker too. */
export const WORKER = Number(process.env.TEST_PARALLEL_INDEX ?? 0)
// Each worker's server and UI take the next two blocks, and must stay below 5173, where `vite` dev servers start and count up when it's taken.
const MAX_WORKERS = 10

export function portsOf(worker: number) {
  if (worker >= MAX_WORKERS) throw new Error(`The browser tests have ports for at most ${MAX_WORKERS} workers`)
  return {
    SERVER_PORT: 3100 + SLOT + worker * 2 * SLOTS,
    UI_PORT: 3200 + SLOT + worker * 2 * SLOTS,
    TCP_STREAM_PORT: 8376 + SLOT + worker * SLOTS,
    NMEA0183_PORT: 10111 + SLOT + worker * SLOTS
  }
}

export const { SERVER_PORT, UI_PORT, TCP_STREAM_PORT, NMEA0183_PORT } = portsOf(WORKER)
export const SERVER_URL = `http://localhost:${SERVER_PORT}`
