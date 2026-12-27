import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { setTimeout } from 'node:timers/promises'

/**
 * Runs a command and waits for it, with its output passed on.
 * @param {string} command
 * @param {string[]} args
 * @param {object} options
 * @param {string} [options.cwd]
 * @param {number} options.minutes How long it may take in CI, which is below the job's limit so one that hangs still leaves its logs
 * @param {(line: string) => void} [options.onLine] Gets each line of its output
 */
export async function follow(command, args, { cwd, minutes, onLine }) {
  const started = spawn(command, args, { cwd, stdio: ['inherit', onLine ? 'pipe' : 'inherit', 'inherit'] })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => started.kill(signal))
  if (onLine) {
    started.stdout.pipe(process.stdout, { end: false })
    createInterface({ input: started.stdout }).on('line', onLine)
  }
  let isLate = false
  const limit = process.env.CI && globalThis.setTimeout(() => (isLate = started.kill('SIGKILL')), minutes * 60_000)
  const closed = new Promise((resolve) => started.once('close', resolve))
  const code = await new Promise((resolve) =>
    started.once('exit', resolve).once('error', (error) => {
      console.error(error.message)
      resolve(1)
    })
  )
  // The last of its output can come after it has ended. What it started can also outlive it and keep the output open.
  if (onLine) await Promise.race([closed, setTimeout(5000)])
  // Otherwise this program would stay for as long as that does.
  started.stdout?.destroy()
  clearTimeout(limit)
  return { code: code ?? 1, result: code === 0 ? 'passed' : isLate ? 'timedout' : 'failed' }
}
