import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** Builds the three files Obsidian loads; `public/` holds the manifest and styles. */
export default defineConfig({
  root: here('.'),
  build: {
    outDir: here('dist'),
    emptyOutDir: true,
    // Obsidian on iOS runs in the system WebView, which can be older than the app.
    target: 'es2020',
    lib: { entry: here('src/main.ts'), formats: ['cjs'], fileName: () => 'main.js' },
    rollupOptions: { external: ['obsidian'], output: { exports: 'named' } },
  },
})
