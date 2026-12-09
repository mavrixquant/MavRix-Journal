import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@mavrix/shared/validators': fileURLToPath(
        new URL('../../packages/shared/src/validators.js', import.meta.url)
      ),
      '@mavrix/shared/constants': fileURLToPath(
        new URL('../../packages/shared/src/constants.js', import.meta.url)
      ),
      '@mavrix/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.js', import.meta.url)
      ),
    },
  },
  build: {
    cssMinify: 'esbuild',
    sourcemap: false,
    minify: 'esbuild',
    reportCompressedSize: true,
    chunkSizeWarningLimit: 1000,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
  },
})