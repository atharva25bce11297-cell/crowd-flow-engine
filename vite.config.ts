import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Serves /ort/*.mjs and .wasm directly in Vite dev mode without transform 500 errors. */
function serveOrtFromPublic(): Plugin {
  const ortRoot = path.resolve(process.cwd(), 'public', 'ort');
  return {
    name: 'serve-ort-from-public',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (!cleanUrl.startsWith('/ort/')) return next();
        const rel = decodeURIComponent(cleanUrl.slice('/ort/'.length));
        const target = path.resolve(ortRoot, rel);
        if (!target.startsWith(ortRoot + path.sep)) return next();
        if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) return next();
        res.setHeader(
          'Content-Type',
          cleanUrl.endsWith('.wasm')
            ? 'application/wasm'
            : 'application/javascript; charset=utf-8'
        );
        fs.createReadStream(target).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serveOrtFromPublic()],
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/three') ||
            id.includes('node_modules/@react-three') ||
            id.includes('node_modules/postprocessing') ||
            id.includes('node_modules/three-stdlib')
          ) {
            return 'three';
          }
          if (id.includes('node_modules/onnxruntime-web')) {
            return 'onnx';
          }
        },
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/public/textures/**', '**/backend/**', '**/ml/**'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});