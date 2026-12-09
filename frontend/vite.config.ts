import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiTarget = process.env.API_PROXY_TARGET || 'http://localhost:8000'
const wsTarget = apiTarget.replace(/^http/, 'ws')
const previewMode = process.env.BASE44_PREVIEW_MODE === '1'

// The sandbox preview proxies https://3000-<host> to this dev server, so the
// Host header is not localhost and HMR must ride the public 443/wss endpoint.
const allowedHosts: string[] = ['localhost', '127.0.0.1']
if (previewMode && process.env.BASE44_SANDBOX_HOST_DOMAIN) {
  allowedHosts.push('.' + process.env.BASE44_SANDBOX_HOST_DOMAIN)
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts,
    hmr: previewMode ? { protocol: 'wss', clientPort: 443 } : undefined,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/ws': { target: wsTarget, ws: true, changeOrigin: true },
    },
  },
  preview: { host: '0.0.0.0', port: 3000, allowedHosts },
})
