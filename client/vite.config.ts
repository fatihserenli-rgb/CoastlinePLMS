import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The client talks to the Java server only through /api. In development and preview the
// requests are proxied to the server, so the browser sees a single origin (also through the tunnel).
const apiProxy = {
  '/api': { target: 'http://localhost:8080', changeOrigin: false },
}

// Hosts that may reach the dev/preview server: the Cloudflare quick tunnel used for phone tests.
const allowedHosts = ['.trycloudflare.com']

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // classic: the generated service worker loads its parts and the push handler with importScripts
      devOptions: { enabled: true, type: 'classic' },
      pwaAssets: {
        image: 'public/logo.svg',
        preset: 'minimal-2023',
        overrideManifestIcons: true,
      },
      manifest: {
        name: 'PLMS – Personal Library',
        short_name: 'PLMS',
        description: 'Catalog, lend and track your books and DVDs on all your devices.',
        theme_color: '#1e3a5f',
        background_color: '#f5f7fa',
        display: 'standalone',
        start_url: '/',
        scope: '/',
      },
      workbox: {
        // Without webmanifest: the plugin adds manifest.webmanifest itself. Listed twice with different revisions,
        // Workbox stops with an error, nothing is precached and the app does not open offline.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // notifications of the device (FR-53, step 9)
        importScripts: ['push-handler.js'],
        // Covers and posters of the online services (FR-26) are kept on the device, so that they are shown
        // offline too once they have been seen. The service worker fetches them itself, so these hosts must also be
        // in connect-src of the Content Security Policy (SecurityConfig.java).
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.hostname === 'books.google.com' ||
              url.hostname.endsWith('.googleusercontent.com') ||
              url.hostname === 'm.media-amazon.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'covers',
              expiration: { maxEntries: 2000, maxAgeSeconds: 90 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
    allowedHosts,
    // Playwright writes reports and traces there; watching them would reload every open page during the tests.
    watch: { ignored: ['**/e2e/**', '**/dev-dist/**'] },
  },
  // Bundled at start: otherwise Vite finds it only when the first page loads and reloads every open page.
  optimizeDeps: { include: ['workbox-window'] },
  preview: { port: 4173, strictPort: true, proxy: apiProxy, allowedHosts },
})
