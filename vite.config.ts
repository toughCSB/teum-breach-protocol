import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { teumApiPlugin } from './server/apiPlugin';

export default defineConfig({
  plugins: [react(), teumApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
