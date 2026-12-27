import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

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
  const limit = process.env.CI && setTimeout(() => (isLate = started.kill('SIGKILL')), minutes * 60_000)
  const code = await new Promise((resolve) =>
    // With its output read here, it is only over once all of that has come.
    started.once(onLine ? 'close' : 'exit', resolve).once('error', (error) => {
      console.error(error.message)
      resolve(1)
    })
  )
  clearTimeout(limit)
  return { code: code ?? 1, result: code === 0 ? 'passed' : isLate ? 'timedout' : 'failed' }
}
