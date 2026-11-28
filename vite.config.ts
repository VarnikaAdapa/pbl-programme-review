import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The React app lives in client/. In development Vite runs on :5173 and
// forwards API and image requests to the Express server on :3001.
// In production Express serves the built files from dist/client.
export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/evidence': 'http://localhost:3001',
    },
  },
});
