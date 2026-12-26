import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANDIDATES } from './fetch-previews.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREVIEWS_DIR = path.join(__dirname, 'cache', 'previews');
const SHEETS_DIR = path.join(__dirname, 'cache', 'sheets');

function readBmp24(buf) {
  const dataOffset = buf.readUInt32LE(10);
  const w = buf.readInt32LE(18);
  const hRaw = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  const h = Math.abs(hRaw);
  const topDown = hRaw < 0;
  const bytesPerPixel = bpp / 8;
  const rowStride = Math.floor((w * bpp + 31) / 32) * 4;
  const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const srcY = topDown ? y : h - 1 - y;
    const srcRow = dataOffset + srcY * rowStride;
    for (let x = 0; x < w; x++) {
      const si = srcRow + x * bytesPerPixel;
      const di = (y * w + x) * 3;
      rgb[di] = buf[si + 2];     // R
      rgb[di + 1] = buf[si + 1]; // G
      rgb[di + 2] = buf[si];     // B
    }
  }
  return { w, h, rgb };
}

function writeBmp24(w, h, rgb) {
  const rowStride = Math.floor((w * 24 + 31) / 32) * 4;
  const pixelBytes = rowStride * h;
  const out = Buffer.alloc(54 + pixelBytes);
  out.write('BM', 0);
  out.writeUInt32LE(54 + pixelBytes, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(-h, 22); // top-down
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(pixelBytes, 34);
  for (let y = 0; y < h; y++) {
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 3;
      const di = dstRow + x * 3;
      out[di] = rgb[si + 2];     // B
      out[di + 1] = rgb[si + 1]; // G
      out[di + 2] = rgb[si];     // R
    }
  }
  return out;
}

async function makeSheet(name, files, cols, tileW = 240, tileH = 200) {
  const rows = Math.ceil(files.length / cols);
  const pad = 6;
  const outW = cols * tileW + (cols + 1) * pad;
  const outH = rows * tileH + (rows + 1) * pad;
  const canvas = Buffer.alloc(outW * outH * 3, 24);

  const tmpDir = path.join(SHEETS_DIR, `tmp_${name}`);
  await fs.rm(tmpDir, { recursive: true, force: true });
  await fs.mkdir(tmpDir, { recursive: true });

  for (let i = 0; i < files.length; i++) {
    const tmpBmp = path.join(tmpDir, `t_${i}.bmp`);
    execFileSync('/usr/bin/sips', ['-s', 'format', 'bmp', '-Z', String(Math.min(tileW, tileH)), files[i], '--out', tmpBmp], {
      stdio: 'pipe',
    });
    const bmpBuf = await fs.readFile(tmpBmp);
    const { w, h, rgb } = readBmp24(bmpBuf);
    const c = i % cols;
    const r = Math.floor(i / cols);
    const ox = pad + c * (tileW + pad) + Math.floor((tileW - w) / 2);
    const oy = pad + r * (tileH + pad) + Math.floor((tileH - h) / 2);
    for (let y = 0; y < h; y++) {
      const dy = oy + y;
      if (dy < 0 || dy >= outH) continue;
      for (let x = 0; x < w; x++) {
        const dx = ox + x;
        if (dx < 0 || dx >= outW) continue;
        const si = (y * w + x) * 3;
        const di = (dy * outW + dx) * 3;
        canvas[di] = rgb[si];
        canvas[di + 1] = rgb[si + 1];
        canvas[di + 2] = rgb[si + 2];
      }
    }
  }

  const outBmp = path.join(tmpDir, `${name}.bmp`);
  const outPng = path.join(SHEETS_DIR, `${name}.png`);
  await fs.writeFile(outBmp, writeBmp24(outW, outH, canvas));
  execFileSync('/usr/bin/sips', ['-s', 'format', 'png', outBmp, '--out', outPng], { stdio: 'pipe' });
  await fs.rm(tmpDir, { recursive: true, force: true });
  console.log(`Created ${outPng} (${cols}x${rows}, ${outW}x${outH}, ${files.length} items)`);
}

async function main() {
  await fs.mkdir(SHEETS_DIR, { recursive: true });

  const hdriFiles = CANDIDATES.hdris.map((id) => path.join(PREVIEWS_DIR, `hdris_${id}.png`));
  await makeSheet('sheet-hdris', hdriFiles, 4, 340, 190);

  const texFiles = CANDIDATES.textures.map((id) => path.join(PREVIEWS_DIR, `textures_${id}.png`));
  await makeSheet('sheet-textures', texFiles, 6, 220, 220);

  const modelFiles = CANDIDATES.models.map((id) => path.join(PREVIEWS_DIR, `models_${id}.png`));
  await makeSheet('sheet-models-1', modelFiles.slice(0, 25), 5, 240, 210);
  await makeSheet('sheet-models-2', modelFiles.slice(25), 5, 240, 210);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
