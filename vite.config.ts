import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { demoCampaignConsole } from './src/demo/vite-console.js';
export default defineConfig({
  root: 'web',
  plugins: [react(), demoCampaignConsole()],
  server: { host: '127.0.0.1' },
  build: { outDir: 'dist' },
});
