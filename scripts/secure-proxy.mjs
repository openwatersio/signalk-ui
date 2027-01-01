#!/usr/bin/env node
// Puts a self-signed certificate in front of a server, as on a boat that has SSL on. It makes a new one each time.
//
//   node scripts/secure-proxy.mjs 3443 3710    https://localhost:3443 is then http://localhost:3710
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:tls'

const [port, to] = process.argv.slice(2).map(Number)
if (!port || !to) {
  console.error('Usage: node scripts/secure-proxy.mjs <port> <port of the server>')
  process.exit(1)
}

const folder = mkdtempSync(path.join(tmpdir(), 'signalk-certificate-'))
const [key, cert] = ['key.pem', 'cert.pem'].map((name) => path.join(folder, name))
try {
  // prettier-ignore
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'pipe' })
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (caller) => {
    const boat = connect(to, 'localhost')
    // Either side can hang up in the middle, and an app that doesn't trust the certificate does.
    for (const [one, other] of [
      [caller, boat],
      [boat, caller]
    ])
      one.on('error', () => other.destroy()).pipe(other)
  })
  server.listen(port, 'localhost', () => console.log(`https://localhost:${port} is http://localhost:${to}`))
} finally {
  rmSync(folder, { recursive: true })
}
