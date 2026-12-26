import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');

export const USER_AGENT =
  'AfterTheRain-Village/1.0 (https://polyhaven.com/a/; Three.js realistic medieval village environment test)';

async function fetchJson(url, cacheFile) {
  const fullPath = path.join(CACHE_DIR, cacheFile);
  try {
    const existing = await fs.readFile(fullPath, 'utf8');
    console.log(`[cache hit] ${cacheFile}`);
    return JSON.parse(existing);
  } catch {
    // fetch fresh
  }

  console.log(`[fetching] ${url}`);
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const data = await res.json();
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(fullPath, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

async function main() {
  const swagger = await fetchJson('https://api.polyhaven.com/api-docs/swagger.json', 'swagger.json');
  const types = await fetchJson('https://api.polyhaven.com/types', 'types.json');
  const taxonomy = await fetchJson('https://api.polyhaven.com/taxonomy', 'taxonomy.json');
  const hdris = await fetchJson('https://api.polyhaven.com/assets?type=hdris', 'assets-hdris.json');
  const textures = await fetchJson('https://api.polyhaven.com/assets?type=textures', 'assets-textures.json');
  const models = await fetchJson('https://api.polyhaven.com/assets?type=models', 'assets-models.json');

  console.log('--- Poly Haven Catalog Summary ---');
  console.log(`API Title: ${swagger?.info?.title} v${swagger?.info?.version}`);
  console.log(`Types: ${JSON.stringify(types)}`);
  console.log(`HDRIs: ${Object.keys(hdris).length}`);
  console.log(`Textures: ${Object.keys(textures).length}`);
  console.log(`Models: ${Object.keys(models).length}`);

  const sampleHdriKey = Object.keys(hdris)[0];
  const sampleTexKey = Object.keys(textures)[0];
  const sampleModelKey = Object.keys(models)[0];
  console.log('\nSample HDRI entry:', sampleHdriKey, JSON.stringify(hdris[sampleHdriKey]).slice(0, 300));
  console.log('Sample Texture entry:', sampleTexKey, JSON.stringify(textures[sampleTexKey]).slice(0, 300));
  console.log('Sample Model entry:', sampleModelKey, JSON.stringify(models[sampleModelKey]).slice(0, 300));
  console.log('\nTaxonomy keys:', Object.keys(taxonomy));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
