import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Where the FastAPI backend lives during local development.
 *
 * We use 127.0.0.1 (not "localhost") on purpose: on some Windows + Node
 * setups "localhost" resolves to the IPv6 address ::1 first, while uvicorn
 * usually listens on IPv4 only, which gives confusing "connection refused"
 * errors.
 *
 * NEXUS_BACKEND_URL is an optional override used only by dev-tools/ for
 * testing against the mock backend. It is NOT a secret. Normal use needs
 * no environment variable at all.
 */
const BACKEND_URL = process.env.NEXUS_BACKEND_URL || 'http://127.0.0.1:8000'

/**
 * The browser only ever talks to this dev server (same origin), so CORS is
 * never involved and the Python backend does not need to change.
 *
 *   browser  GET  /api/health  ->  Vite dev server  ->  GET  http://127.0.0.1:8000/health
 *   browser  POST /api/chat    ->  Vite dev server  ->  POST http://127.0.0.1:8000/chat
 *
 * `rewrite` strips the "/api" prefix before forwarding.
 */
const apiProxy = {
  '/api': {
    target: BACKEND_URL,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
    configure: (proxy) => {
      // If the backend is not running at all, answer with a 502 that carries
      // a marker header. Our frontend uses it to tell "FastAPI is not
      // running" apart from "FastAPI answered with its own 502".
      // (Registered here, before Vite's own handler, so ours wins.)
      proxy.on('error', (_err, _req, res) => {
        if (res && typeof res.writeHead === 'function' && !res.headersSent) {
          res.writeHead(502, {
            'Content-Type': 'application/json',
            'X-NexusAI-Proxy-Error': 'backend-unreachable',
          })
          res.end(JSON.stringify({ detail: 'backend_unreachable' }))
        }
      })
    },
  },
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  // `npm run preview` serves the production build locally. It is NOT a
  // production web server, but it is handy for testing `npm run build`.
  preview: {
    port: 4173,
    proxy: apiProxy,
  },
})
