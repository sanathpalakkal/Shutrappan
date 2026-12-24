import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { privateFilePatterns } from './server/private-files';
export default defineConfig({ plugins: [react()], build: { chunkSizeWarningLimit: 1400 }, server: { host: '127.0.0.1', fs: { strict: true, deny: privateFilePatterns(process.env.DATA_DIR || '.data') } } });
