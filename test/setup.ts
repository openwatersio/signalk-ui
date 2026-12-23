import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { FullConfig } from '@playwright/test'
import { portsOf } from './ports'
import { BUILD, claim, clear, prepare } from './signalk'

/** Runs once, before any worker starts. */
export default async function setup(config: FullConfig) {
  // Every worker's ports are checked, so one that is taken stops the run before any test.
  for (let worker = 0; worker < config.workers; worker++) await claim(Object.values(portsOf(worker)))
  clear()
  await Promise.all([promisify(execFile)('npx', ['vite', 'build', '--outDir', BUILD]), prepare()])
}
