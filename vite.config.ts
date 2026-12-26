import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function screenshotSavePlugin(): Plugin {
  return {
    name: 'atr-save-screenshot',
    configureServer(server) {
      server.middlewares.use('/__save_shot', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = url.searchParams.get('name') || 'shot.png';
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const outDir = path.resolve(process.cwd(), 'screenshots');
          fs.mkdirSync(outDir, { recursive: true });
          const outPath = path.join(outDir, safeName);
          fs.writeFileSync(outPath, Buffer.concat(chunks));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, path: outPath }));
        });
      });

      server.middlewares.use('/__save_bench', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = url.searchParams.get('name') || 'bench.json';
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const outDir = path.resolve(process.cwd(), 'screenshots');
          fs.mkdirSync(outDir, { recursive: true });
          const outPath = path.join(outDir, safeName);
          fs.writeFileSync(outPath, Buffer.concat(chunks));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, path: outPath }));
        });
      });

      server.middlewares.use('/__save_frame', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        const idx = url.searchParams.get('i') || '0000';
        const safeIdx = idx.replace(/[^0-9]/g, '').padStart(4, '0');
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const outDir = path.join(os.tmpdir(), 'atr-video-frames');
          fs.mkdirSync(outDir, { recursive: true });
          const outPath = path.join(outDir, `frame_${safeIdx}.jpg`);
          fs.writeFileSync(outPath, Buffer.concat(chunks));
          res.setHeader('Content-Type', 'application/json');
          res.end('{"ok":true}');
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [screenshotSavePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  assetsInclude: ['**/*.hdr', '**/*.exr', '**/*.glb', '**/*.gltf', '**/*.ogg', '**/*.mp3', '**/*.wav'],
});
