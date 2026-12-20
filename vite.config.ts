import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { watch: { usePolling: true, interval: 450 } },
  build: {
    // The offline edition embeds one script and one stylesheet, including fonts.
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 850,
  },
})
