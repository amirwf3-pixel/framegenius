/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.GITHUB_ACTIONS === 'true' ? '/framegenius/' : '/',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5175, strictPort: true, allowedHosts: ['.e2b.app'] },
  preview: { host: '0.0.0.0', port: 4175, strictPort: true, allowedHosts: ['.e2b.app'] },
  build: { target: 'es2022' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
