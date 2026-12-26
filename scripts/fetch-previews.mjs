import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');
const PREVIEWS_DIR = path.join(CACHE_DIR, 'previews');
const FILES_DIR = path.join(CACHE_DIR, 'files');

const USER_AGENT =
  'AfterTheRain-Village/1.0 (https://polyhaven.com/a/; Three.js realistic medieval village environment test)';

export const CANDIDATES = {
  hdris: [
    'kloppenheim_01_puresky',
    'kloppenheim_06_puresky',
    'evening_road_01_puresky',
    'belfast_sunset_puresky',
    'qwantani_dusk_2_puresky',
    'industrial_sunset_puresky',
    'kloofendal_misty_morning_puresky',
    'kloofendal_overcast_puresky',
  ],
  textures: [
    // Cobblestone
    'cobblestone_01',
    'cobblestone_02',
    'cobblestone_large_01',
    'stone_floor',
    // Stone wall
    'old_stone_wall',
    'old_stone_wall_02',
    'castle_wall_varriation',
    // Weathered wood
    'weathered_planks',
    'weathered_peeling_timber',
    'dark_wooden_planks',
    // Brick
    'medieval_red_brick',
    'mixed_brick_wall',
    // Plaster
    'medieval_wall_01',
    'painted_plaster_wall',
    'beige_wall_001',
    // Roof tiles
    'clay_roof_tiles_02',
    'roof_slates_02',
    'ceramic_roof_01',
    // Rusty metal
    'rusty_metal',
    'rust_coarse_01',
    // Mud
    'brown_mud_02',
    'mud_forest',
    // Moss
    'mossy_rock',
    'lichen_rock',
    // Grass
    'forrest_ground_01',
    'leafy_grass',
    // Gravel
    'dry_river_pebbles',
    'gravel',
    // Bark
    'bark_brown_01',
    'bark_willow_02',
    // Interior wood floor & Cliff rock
    'old_wood_floor',
    'rock_face_03',
  ],
  models: [
    // Barrels & Crates
    'wine_barrel_01',
    'wooden_barrels_01',
    'wooden_crate_01',
    'wooden_crate_02',
    // Benches, Tables, Chairs, Stools, Rustic Furniture
    'painted_wooden_bench',
    'wooden_picnic_table',
    'WoodenTable_02',
    'WoodenChair_01',
    'painted_wooden_chair_01',
    'wooden_stool_01',
    'round_wooden_table_02',
    'GothicCabinet_01',
    'painted_wooden_shelves',
    // Flower pots, Planters, Ceramics
    'planter_box_01',
    'planter_box_02',
    'planter_pot_clay',
    'ceramic_pot',
    'antique_ceramic_vase_01',
    'jug_01',
    // Rocks
    'rock_07',
    'rock_09',
    'rock_moss_set_01',
    'rock_moss_set_02',
    // Trees, Shrubs, Ferns, Weeds
    'fir_sapling',
    'jacaranda_tree',
    'tree_stump_01',
    'shrub_03',
    'shrub_04',
    'shrub_sorrel_01',
    'fern_02',
    'weed_plant_02',
    'moss_01',
    // Tools & Everyday medieval props
    'wooden_bucket_01',
    'wooden_ladder',
    'wooden_broom',
    'wooden_axe',
    'rusted_spade_01',
    'wicker_basket_01',
    'wine_bottles_01',
    'brass_goblets',
    // Lighting & Architectural props
    'street_lamp_01',
    'street_lamp_02',
    'Lantern_01',
    'wooden_lantern_01',
    'lantern_chandelier_01',
    'vintage_oil_lamp',
    'wooden_candlestick',
    'large_castle_door',
    'stone_fire_pit',
  ],
};

async function fetchWithRetry(url, isJson = true) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return isJson ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

async function main() {
  await fs.mkdir(PREVIEWS_DIR, { recursive: true });
  await fs.mkdir(FILES_DIR, { recursive: true });

  const catalogs = {
    hdris: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-hdris.json'), 'utf8')),
    textures: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-textures.json'), 'utf8')),
    models: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-models.json'), 'utf8')),
  };

  const tasks = [];
  for (const [type, ids] of Object.entries(CANDIDATES)) {
    for (const id of ids) {
      const meta = catalogs[type][id];
      if (!meta) {
        console.warn(`[MISSING in catalog] ${type}/${id}`);
        continue;
      }
      tasks.push({ type, id, meta });
    }
  }

  console.log(`Fetching previews and file metadata for ${tasks.length} candidates...`);

  await runPool(tasks, 6, async ({ type, id, meta }) => {
    const fileMetaPath = path.join(FILES_DIR, `${id}.json`);
    try {
      await fs.access(fileMetaPath);
    } catch {
      const data = await fetchWithRetry(`https://api.polyhaven.com/files/${id}`, true);
      await fs.writeFile(fileMetaPath, JSON.stringify(data), 'utf8');
    }

    const thumbPath = path.join(PREVIEWS_DIR, `${type}_${id}.png`);
    try {
      await fs.access(thumbPath);
    } catch {
      const thumbUrl = meta.thumbnail_url || `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=384`;
      const buf = await fetchWithRetry(thumbUrl, false);
      await fs.writeFile(thumbPath, buf);
    }
  });

  // Summarize downloadable specs
  console.log('\n=== CANDIDATE SPECS SUMMARY ===');
  for (const [type, ids] of Object.entries(CANDIDATES)) {
    console.log(`\n--- ${type.toUpperCase()} (${ids.length}) ---`);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const meta = catalogs[type][id];
      if (!meta) continue;
      const files = JSON.parse(await fs.readFile(path.join(FILES_DIR, `${id}.json`), 'utf8'));

      if (type === 'hdris') {
        const hdr2k = files.hdri?.['2k']?.hdr;
        const hdr4k = files.hdri?.['4k']?.hdr;
        console.log(
          `[${String(i).padStart(2, '0')}] ${id} | 2k:${hdr2k ? (hdr2k.size / 1e6).toFixed(1) + 'MB' : 'no'} | 4k:${hdr4k ? (hdr4k.size / 1e6).toFixed(1) + 'MB' : 'no'}`
        );
      } else if (type === 'textures') {
        const maps = ['Diffuse', 'nor_gl', 'Rough', 'AO', 'arm', 'Displacement'].filter((k) => files[k]?.['2k']);
        const arm2k = files.arm?.['2k']?.jpg?.size || files.arm?.['2k']?.png?.size || 0;
        const diff2k = files.Diffuse?.['2k']?.jpg?.size || files.Diffuse?.['2k']?.png?.size || 0;
        console.log(
          `[${String(i).padStart(2, '0')}] ${id} | maps:[${maps.join(',')}] | diff2k:${(diff2k / 1e6).toFixed(2)}MB arm2k:${(arm2k / 1e6).toFixed(2)}MB`
        );
      } else {
        const g1k = files.gltf?.['1k']?.gltf;
        const g2k = files.gltf?.['2k']?.gltf;
        let total1k = 0;
        if (g1k) {
          total1k = g1k.size + Object.values(g1k.include || {}).reduce((s, f) => s + (f.size || 0), 0);
        }
        let total2k = 0;
        if (g2k) {
          total2k = g2k.size + Object.values(g2k.include || {}).reduce((s, f) => s + (f.size || 0), 0);
        }
        const binSize = Object.entries(g1k?.include || {}).find(([k]) => k.endsWith('.bin'))?.[1]?.size || 0;
        console.log(
          `[${String(i).padStart(2, '0')}] ${id} | poly:${meta.polycount} | bin:${(binSize / 1e6).toFixed(2)}MB | 1k:${(total1k / 1e6).toFixed(1)}MB | 2k:${(total2k / 1e6).toFixed(1)}MB`
        );
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
