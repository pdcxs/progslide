import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Builds the tiny standalone playback runtime that gets inlined into exported
 * HTML files. It shares every renderer with the editor so exports and previews
 * can never drift apart.
 */
export default defineConfig({
  plugins: [react()],
  // Library mode does not automatically replace NODE_ENV like the app build
  // does. The exported player runs in a browser with no Node globals, so bake
  // React's production build in here.
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: path.join(root, 'src/generated/player'),
    emptyOutDir: true,
    copyPublicDir: false,
    cssCodeSplit: true,
    assetsInlineLimit: 100_000_000,
    lib: {
      entry: path.join(root, 'src/player/export-entry.tsx'),
      name: 'ProgSlidePlayer',
      formats: ['iife'],
      fileName: () => 'player.js',
      cssFileName: 'player',
    },
  },
});
