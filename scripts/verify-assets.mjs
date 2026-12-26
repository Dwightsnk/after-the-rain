import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

async function main() {
  const manifestPath = path.join(PUBLIC_DIR, 'assets', 'assets-manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

  let missing = 0;
  let totalFiles = 0;

  const checkFile = async (rel) => {
    totalFiles++;
    const full = path.join(PUBLIC_DIR, rel);
    try {
      const st = await fs.stat(full);
      if (st.size === 0) {
        console.error(`[EMPTY] ${rel}`);
        missing++;
      }
    } catch {
      console.error(`[MISSING] ${rel}`);
      missing++;
    }
  };

  for (const h of manifest.hdris) {
    await checkFile(h.file);
    await checkFile(h.preview);
  }
  for (const t of manifest.textures) {
    for (const f of Object.values(t.maps)) await checkFile(String(f));
    await checkFile(t.preview);
  }
  for (const m of manifest.models) {
    await checkFile(m.file);
    await checkFile(m.preview);
  }

  console.log(
    `Verified ${manifest.hdris.length} HDRIs, ${manifest.textures.length} PBR textures, ${manifest.models.length} 3D models (${totalFiles} local files, ${manifest.totalAssetsSizeMB} MB). Missing/empty: ${missing}`
  );
  if (missing > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
