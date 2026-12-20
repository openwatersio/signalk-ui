import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  const server = loadEnv(mode, process.cwd(), 'SIGNALK_').SIGNALK_URL || 'http://localhost:3000'
  const base = command === 'serve' ? '/signalk-ui/' : './'
  return {
    base,
    publicDir: 'static',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve('src') } },
    build: {
      outDir: 'public',
      target: ['chrome111', 'safari16.4', 'firefox128'],
      rollupOptions: { input: { main: 'index.html', panel: 'panel.html' } }
    },
    // Found up front, so opening a page for the first time doesn't reload it.
    optimizeDeps: { entries: ['index.html', 'panel.html'] },
    server: {
      port: 5173,
      watch: { ignored: ['**/.signalk/**', '**/design/**', '**/docs/research/**'] },
      open: base,
      proxy: {
        // Everything outside this UI belongs to the Signal K server: its API, the stock UI, and every webapp.
        '^/(?!signalk-ui/)': {
          target: server,
          changeOrigin: true,
          rewriteWsOrigin: true,
          ws: true,
          secure: false,
          configure(proxy) {
            // A server on HTTPS marks its login cookie Secure, which the browser drops on http://localhost.
            proxy.on('proxyRes', (res) => {
              const cookies = res.headers['set-cookie']
              if (cookies) res.headers['set-cookie'] = cookies.map((c) => c.replace(/;\s*secure/i, ''))
            })
          }
        }
      }
    },
    test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['src/test/setup.ts'] }
  }
})
