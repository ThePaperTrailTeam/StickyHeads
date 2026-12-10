import { defineConfig } from 'vite';

// In development, Vite forwards the API and the WebSocket to the server.
export default defineConfig({
  envDir: '../',
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', ws: true },
      '/.proxy/api': {
        target: 'http://localhost:3000',
        ws: true,
        rewrite: (path) => path.replace(/^\/\.proxy/, ''),
      },
    },
  },
  build: { target: 'es2022' },
});
