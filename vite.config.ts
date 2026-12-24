import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { privateFilePatterns } from './server/private-files';
// Vercel serves an Express app's `public/` directory from its CDN, so the built
// site lands there while the editable static files live in `static/`.
export default defineConfig({
  plugins: [react()],
  publicDir: 'static',
  build: { outDir: 'public', emptyOutDir: true, chunkSizeWarningLimit: 1400 },
  server: { host: '127.0.0.1', fs: { strict: true, deny: privateFilePatterns(process.env.DATA_DIR || '.data') } },
});
