import { readFileSync, readdirSync } from 'node:fs'
const seen = new Map()
const look = () => {
  for (const pid of readdirSync('/proc')) if (/^\d+$/.test(pid)) try {
    const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ')
    if (!/chrom|headless_shell/i.test(cmd)) continue
    const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')
    const kind = cmd.match(/--type=(\S+)/)?.[1] ?? 'main'
    seen.set(pid + f[19], [kind, (Number(f[11]) + Number(f[12])) / 100])
  } catch {}
}
setInterval(look, 200)
process.on('SIGTERM', () => {
  look()
  const sum = {}
  for (const [k, v] of seen.values()) sum[k] = Math.round((sum[k] ?? 0) + v)
  console.log('SPLIT', JSON.stringify(sum))
  process.exit()
})
