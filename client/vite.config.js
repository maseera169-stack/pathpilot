import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API is proxied so the auth cookie is same-origin in development.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
});
