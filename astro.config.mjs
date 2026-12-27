import { defineConfig } from 'astro/config'
import tailwind from '@tailwindcss/vite'
import { site } from './config.mjs'
export default defineConfig({
  site: site.origin,
  base: site.pathname,
  output: 'static',
  build: { inlineStylesheets: 'never' },
  vite: { plugins: [tailwind()], build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
})
