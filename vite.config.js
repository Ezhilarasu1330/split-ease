import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { ledgerApiPlugin } from './ledger-api.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), ledgerApiPlugin()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 100000000,
  },
});
