import { defineConfig } from 'vite';

export default defineConfig({
  // Caminhos relativos: o site funciona em qualquer subpasta (ex.: GitHub Pages).
  base: './',
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
});
