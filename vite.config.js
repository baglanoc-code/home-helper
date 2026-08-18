import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        identityCard: resolve(__dirname, 'tools/identity-card/index.html'),
        photo3x4: resolve(__dirname, 'tools/photo-3x4/index.html'),
      },
    },
  },
});
