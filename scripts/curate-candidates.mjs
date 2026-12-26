import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');

async function loadJson(name) {
  return JSON.parse(await fs.readFile(path.join(CACHE_DIR, name), 'utf8'));
}

function searchCatalog(catalog, queries, limit = 15) {
  const results = [];
  for (const [id, meta] of Object.entries(catalog)) {
    const hay = [
      id,
      meta.name || '',
      meta.description || '',
      ...(meta.categories || []),
      ...(meta.tags || []),
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    for (const q of queries) {
      if (hay.includes(q.toLowerCase())) score += 1;
    }
    if (score > 0) {
      results.push({
        id,
        score,
        name: meta.name,
        categories: meta.categories || [],
        tags: (meta.tags || []).slice(0, 8),
        polycount: meta.polycount,
        dims: meta.dimensions,
        thumb: meta.thumbnail_url,
        desc: (meta.description || '').slice(0, 120),
      });
    }
  }
  results.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return results.slice(0, limit);
}

async function main() {
  const hdris = await loadJson('assets-hdris.json');
  const textures = await loadJson('assets-textures.json');
  const models = await loadJson('assets-models.json');

  // Inspect thumbnail URL pattern from first item
  console.log('HDRI keys:', Object.keys(Object.values(hdris)[0]));
  console.log('Tex keys:', Object.keys(Object.values(textures)[0]));
  console.log('Model keys:', Object.keys(Object.values(models)[0]));

  console.log('\n=== HDRIs: Dusk / Sunset / Overcast / Europe / Rain / Mountain ===');
  const hdriGroups = {
    'dusk-overcast-europe': ['sunset', 'overcast', 'evening', 'dusk', 'twilight', 'cloudy', 'europe', 'village', 'mountain', 'mist'],
    'rain-overcast': ['rain', 'wet', 'storm', 'overcast', 'fog', 'mist', 'gloomy', 'cloudy', 'hill'],
    'day-overcast-nature': ['overcast', 'partly cloudy', 'meadow', 'forest', 'valley', 'hill', 'europe', 'mountain'],
  };
  for (const [label, q] of Object.entries(hdriGroups)) {
    console.log(`\n-- ${label} --`);
    for (const r of searchCatalog(hdris, q, 20)) {
      console.log(`  ${r.id} | ${r.name} | cats:[${r.categories.join(',')}] | ${r.desc}`);
    }
  }

  console.log('\n=== TEXTURES by target category ===');
  const texGroups = {
    cobblestone: ['cobblestone', 'cobble', 'paving', 'flagstone'],
    stone_wall: ['stone wall', 'medieval', 'castle', 'rock wall', 'stone_wall', 'rubble'],
    weathered_wood: ['weathered', 'planks', 'wood', 'beam', 'timber', 'old wood'],
    brick_wall: ['brick', 'old brick', 'weathered brick', 'red brick'],
    plaster: ['plaster', 'stucco', 'wall', 'painted_plaster', 'medieval'],
    roof_tiles: ['roof', 'tile', 'slate', 'shingle', 'thatch'],
    rusty_metal: ['rust', 'rusty', 'iron', 'metal', 'corrugated'],
    mud: ['mud', 'dirt', 'wet', 'puddle'],
    moss: ['moss', 'lichen'],
    grass: ['grass', 'meadow', 'lawn', 'foliage'],
    gravel: ['gravel', 'pebble', 'stones'],
    bark: ['bark', 'tree'],
    wood_floor: ['floor', 'planks', 'wood_floor', 'boards'],
    cliff_rock: ['cliff', 'rock_face', 'rock', 'boulder'],
  };
  for (const [label, q] of Object.entries(texGroups)) {
    console.log(`\n-- ${label} --`);
    for (const r of searchCatalog(textures, q, 10)) {
      console.log(`  ${r.id} | ${r.name} | dims:${JSON.stringify(r.dims)} | cats:[${r.categories.join(',')}]`);
    }
  }

  console.log('\n=== ALL MODELS (grouped by category) ===');
  const byCat = {};
  for (const [id, meta] of Object.entries(models)) {
    const cat = (meta.categories && meta.categories[0]) || 'uncategorized';
    if (!byCat[cat]) byCat[cat] = [];
    byCat[cat].push({ id, name: meta.name, poly: meta.polycount, cats: meta.categories || [], tags: (meta.tags || []).slice(0, 6) });
  }
  for (const [cat, list] of Object.entries(byCat).sort()) {
    console.log(`\n-- Category: ${cat} (${list.length}) --`);
    for (const item of list) {
      console.log(`  ${item.id} | ${item.name} | poly:${item.poly} | tags:[${item.tags.join(',')}]`);
    }
  }
}

main().catch(console.error);
