import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { pdfResources } from './scripts/vite-pdf-resources.js'

export default defineConfig({
  plugins: [react(), pdfResources],
  build: { outDir: 'dist', assetsDir: 'static', emptyOutDir: true },
})
