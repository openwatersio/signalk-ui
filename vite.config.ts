import type { ClientRequest } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const LICENSES = 'licenses.md'
const THEME = 'src/styles/theme.css'

/** Vite lists the licenses of what JavaScript imports. Tailwind resolves the theme's own imports, fonts included, unseen by it. */
function styleLicenses(): Plugin {
  return {
    name: 'style-licenses',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const file = bundle[LICENSES]
        if (file?.type !== 'asset') this.error(`${LICENSES} is missing from the build`)
        const names = [...readFileSync(THEME, 'utf8').matchAll(/^@import ['"]((?:@[^/'"]+\/)?[^/'".]+)/gm)].map(
          (m) => m[1]!
        )
        if (!names.length) this.error(`${THEME} imports no packages to list licenses for`)
        const added = names.map((name) => {
          const dir = path.join('node_modules', name)
          const { version, license } = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
          const text = readdirSync(dir).find((entry) => /^licen[cs]e/i.test(entry))
          if (!text) this.error(`${name} has no license file`)
          return `\n## ${name} - ${version} (${license})\n\n${readFileSync(path.join(dir, text), 'utf8').trim()}\n`
        })
        file.source = `${file.source}${added.join('')}`
      }
    }
  }
}

export default defineConfig(({ command, mode }) => {
  const server = loadEnv(mode, process.cwd(), 'SIGNALK_').SIGNALK_URL || 'http://localhost:3000'
  const base = command === 'serve' ? '/ui/' : './'
  // Browsers share cookies across every port on localhost, so previews of different servers would sign each other out.
  // Each server's cookies get its own suffix on the way to the browser, and lose it on the way back.
  const suffix = `__${new URL(server).host.replace(/[^A-Za-z0-9]/g, '_')}`
  const ownCookie = (cookie: string) => cookie.replace(/^\s*([^=;\s]+)=/, `$1${suffix}=`)
  const serverCookies = (req: ClientRequest) => {
    const header = req.getHeader('cookie')
    if (typeof header !== 'string') return
    const kept = header
      .split(/;\s*/)
      .filter((pair) => pair.split('=')[0]!.endsWith(suffix))
      .map((pair) => pair.replace(suffix, ''))
    if (kept.length) req.setHeader('cookie', kept.join('; '))
    else req.removeHeader('cookie')
  }
  return {
    base,
    plugins: [react(), tailwindcss(), styleLicenses()],
    resolve: { alias: { '@': path.resolve('src') } },
    build: {
      outDir: 'dist',
      license: { fileName: LICENSES },
      target: ['chrome111', 'safari16.4', 'firefox128'],
      // gallery.html is only for working on this UI, so it isn't built.
      rollupOptions: { input: { main: 'index.html', panel: 'panel.html' } }
    },
    // Found up front, so opening a page for the first time doesn't reload it.
    optimizeDeps: { entries: ['index.html', 'panel.html', 'gallery.html'] },
    server: {
      port: 5173,
      watch: { ignored: ['**/.signalk/**', '**/docs/research/**'] },
      open: base,
      proxy: {
        // Everything outside this UI belongs to the Signal K server: its API, the stock UI, and every webapp.
        '^/(?!ui/)': {
          target: server,
          changeOrigin: true,
          rewriteWsOrigin: true,
          ws: true,
          secure: false,
          configure(proxy) {
            proxy.on('proxyRes', (res) => {
              const cookies = res.headers['set-cookie']
              // A server on HTTPS marks its login cookie Secure, which the browser drops on http://localhost.
              if (cookies) res.headers['set-cookie'] = cookies.map((c) => ownCookie(c.replace(/;\s*secure/i, '')))
            })
            proxy.on('proxyReq', (req, from) => {
              serverCookies(req)
              // A server without security refuses a change from a page at another address, and the pages here are at
              // the preview's. Only their requests go on as the server's own, so one from another site is still refused.
              const { origin, host } = from.headers
              if (origin && host && new Set([`http://${host}`, `https://${host}`]).has(origin))
                req.setHeader('origin', new URL(server).origin)
            })
            proxy.on('proxyReqWs', (req) => serverCookies(req))
          }
        }
      }
    },
    test: {
      // Preparing a page takes longer than most tests, so only those that render get one. Another that needs it asks with
      // `// @vitest-environment jsdom`.
      projects: [
        {
          extends: true,
          test: {
            name: 'components',
            include: ['{src,gallery}/**/*.test.tsx'],
            environment: 'jsdom',
            setupFiles: ['src/test/setup.ts']
          }
        },
        {
          extends: true,
          test: {
            name: 'logic',
            include: ['{src,gallery}/**/*.test.ts', '{scripts,test,demo}/**/*.test.mjs'],
            environment: 'node'
          }
        }
      ]
    }
  }
})
