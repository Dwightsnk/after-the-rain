import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(__dirname, 'cache');
const RAW_MODELS_DIR = path.join(CACHE_DIR, 'raw_models');
const OUT_ROOT = path.join(PROJECT_ROOT, 'public', 'assets');

const USER_AGENT =
  'AfterTheRain-Village/1.0 (https://polyhaven.com/a/; Three.js realistic medieval village environment test)';

export const ASSET_PLAN = {
  hdris: [
    {
      id: 'belfast_sunset_puresky',
      res: '2k',
      role: 'After-rain sunset sky dome & primary IBL environment',
      usageLocations: ['Global Skybox (Dusk)', 'Global PBR Reflections', 'Wet Puddle & River Specular'],
    },
    {
      id: 'kloofendal_overcast_puresky',
      res: '2k',
      role: 'Overcast European daylight sky & IBL (Day/Dusk toggle)',
      usageLocations: ['Global Skybox (Day Mode - Key 9)', 'Daytime Diffuse IBL'],
    },
  ],
  textures: [
    { id: 'cobblestone_01', res: '2k', disp: true, role: 'Wet street cobblestone pavement', usageLocations: ['Town Entrance Road', 'Narrow Alleys', 'Bridge Approaches'] },
    { id: 'cobblestone_large_01', res: '2k', disp: true, role: 'Irregular mossy plaza flagstones', usageLocations: ['Central Square', 'Tavern Courtyard', 'Overlook Terrace'] },
    { id: 'castle_wall_varriation', res: '2k', disp: false, role: 'Medieval rough stone masonry', usageLocations: ['Entrance Archway', 'Stone Bridge', 'Building Foundations', 'Retaining Walls'] },
    { id: 'old_stone_wall', res: '2k', disp: false, role: 'Aged village stonework', usageLocations: ['Central Square Well', 'Stone Steps', 'Tavern Fireplace', 'Alley Garden Walls'] },
    { id: 'weathered_planks', res: '2k', disp: false, role: 'Weathered timber cladding & planks', usageLocations: ['Market Stalls', 'Signposts', 'Roof Eaves', 'Tavern Bar & Shutters'] },
    { id: 'dark_wooden_planks', res: '2k', disp: false, role: 'Dark structural oak beams', usageLocations: ['Half-Timber Frames', 'Tavern Ceiling Rafters', 'Window & Door Frames'] },
    { id: 'medieval_red_brick', res: '2k', disp: false, role: 'Aged red masonry brick', usageLocations: ['Chimneys', 'Alley Boundary Walls', 'Tavern Hearth Back'] },
    { id: 'mixed_brick_wall', res: '2k', disp: false, role: 'Weathered mixed brick & stone wall', usageLocations: ['Lower Cottage Facades', 'Alley Retaining Structures'] },
    { id: 'medieval_wall_01', res: '2k', disp: false, role: 'Rough historic lime plaster', usageLocations: ['Upper Stories of Half-Timber Houses', 'Tavern Exterior & Interior Walls'] },
    { id: 'painted_plaster_wall', res: '2k', disp: false, role: 'Aged warm-grey plaster stucco', usageLocations: ['Secondary Cottage Upper Walls', 'Gable Facades'] },
    { id: 'ceramic_roof_01', res: '2k', disp: false, role: 'Mossy weathered medieval clay roof tiles', usageLocations: ['Tavern Roof', 'Central Square Buildings'] },
    { id: 'clay_roof_tiles_02', res: '2k', disp: false, role: 'Terracotta barrel roof tiles', usageLocations: ['Alley Cottages', 'Entrance Gatehouse Roof'] },
    { id: 'roof_slates_02', res: '2k', disp: false, role: 'Weathered European slate roof shingles', usageLocations: ['Townhouses', 'Well Canopy Roof', 'Hillside Cottage'] },
    { id: 'rust_coarse_01', res: '2k', disp: false, role: 'Corroded wrought iron & rusty metal', usageLocations: ['Lantern Brackets', 'Door Hinges', 'Well Crank & Chain', 'Roof Finials'] },
    { id: 'mud_forest', res: '2k', disp: false, role: 'Wet muddy forest earth', usageLocations: ['Riverbanks', 'Roadside Verge', 'Hillside Damp Soil'] },
    { id: 'mossy_rock', res: '2k', disp: false, role: 'Moss-draped damp stone', usageLocations: ['Building Damp Bases', 'Bridge Piers', 'River Embankment'] },
    { id: 'forrest_ground_01', res: '2k', disp: false, role: 'Damp meadow grass & moss ground', usageLocations: ['Hillside Slopes', 'Village Outskirts', 'Overlook Clearing'] },
    { id: 'dry_river_pebbles', res: '2k', disp: false, role: 'Smooth river pebbles & gravel', usageLocations: ['Riverbed', 'Stream Shore', 'Hillside Gravel Path'] },
    { id: 'bark_willow_02', res: '2k', disp: false, role: 'Rough European tree bark', usageLocations: ['Broadleaf Village Trees', 'Timber Fence Posts'] },
    { id: 'old_wood_floor', res: '2k', disp: false, role: 'Worn dark tavern floorboards', usageLocations: ['Tavern Interior Floor', 'Market Stall Decks'] },
    { id: 'rock_face_03', res: '2k', disp: false, role: 'Alpine cliff & gorge rock', usageLocations: ['Hillside Cliff Outcrops', 'Distant Mountain Ridges', 'River Gorge Walls'] },
  ],
  models: [
    { id: 'wine_barrel_01', res: '2k', role: 'Oak wine barrel with iron hoops', usageLocations: ['Central Square', 'Tavern Interior', 'Alley Corners'] },
    { id: 'wooden_crate_01', res: '2k', role: 'Weathered merchant timber crate', usageLocations: ['Market Stalls', 'Town Entrance', 'Alleys'] },
    { id: 'wooden_crate_02', res: '1k', role: 'Rustic storage crate', usageLocations: ['Market Stalls', 'Tavern Back', 'Alley Stacks'] },
    { id: 'painted_wooden_bench', res: '2k', role: 'Rustic timber village bench', usageLocations: ['Central Square', 'Riverbank', 'Hillside Overlook'] },
    { id: 'wooden_picnic_table', res: '2k', role: 'Weathered outdoor timber table', usageLocations: ['Tavern Patio', 'Central Square'] },
    { id: 'WoodenChair_01', res: '2k', simplifyRatio: 0.28, role: 'Carved Gothic oak tavern chair', usageLocations: ['Tavern Interior'] },
    { id: 'wooden_stool_01', res: '2k', simplifyRatio: 0.35, role: 'Worn three-legged wooden stool', usageLocations: ['Tavern Bar & Tables', 'Market Stalls'] },
    { id: 'round_wooden_table_02', res: '2k', role: 'Round dark wood tavern table', usageLocations: ['Tavern Interior'] },
    { id: 'GothicCabinet_01', res: '2k', simplifyRatio: 0.45, role: 'Carved medieval oak cabinet', usageLocations: ['Tavern Interior'] },
    { id: 'painted_wooden_shelves', res: '1k', role: 'Rustic timber shelf unit', usageLocations: ['Tavern Bar Wall'] },
    { id: 'planter_box_01', res: '2k', simplifyRatio: 0.45, role: 'Weathered timber flower planter trough', usageLocations: ['Central Square', 'Narrow Alleys', 'Tavern Porch'] },
    { id: 'planter_pot_clay', res: '1k', role: 'Mossy terracotta flower pot', usageLocations: ['House Steps', 'Alley Walls', 'Window Ledges'] },
    { id: 'ceramic_pot', res: '1k', role: 'Glazed earthenware cooking pot', usageLocations: ['Market Stalls', 'Tavern Hearth', 'Alley Doorsteps'] },
    { id: 'rock_07', res: '2k', simplifyRatio: 0.22, role: 'Large mossy mountain boulder', usageLocations: ['Riverbanks', 'Hillside Trail', 'Town Entrance'] },
    { id: 'rock_moss_set_01', res: '2k', simplifyRatio: 0.12, role: 'Natural mossy boulder cluster', usageLocations: ['River Embankment', 'Entrance Roadside', 'Overlook'] },
    { id: 'rock_moss_set_02', res: '2k', simplifyRatio: 0.12, role: 'Wet grey river stones cluster', usageLocations: ['Riverbed & Banks', 'Stone Bridge Base'] },
    { id: 'tree_stump_01', res: '2k', simplifyRatio: 0.14, role: 'Mossy woodland tree stump', usageLocations: ['Woodcutter Corner', 'Hillside Path', 'Riverbank'] },
    { id: 'fir_sapling', res: '1k', simplifyRatio: 0.06, alphaCutout: true, role: 'European mountain fir conifers', usageLocations: ['Hillside Woods', 'Town Entrance', 'River Gorge'] },
    { id: 'shrub_04', res: '1k', simplifyRatio: 0.24, alphaCutout: true, role: 'Leafy village hedgerow & riverbank shrubs', usageLocations: ['Town Entrance', 'Riverbanks', 'Alley Gardens', 'Hillside'] },
    { id: 'shrub_sorrel_01', res: '1k', alphaCutout: true, role: 'Flowering woodland herb clusters', usageLocations: ['Planter Boxes', 'Cottage Gardens', 'Stone Steps'] },
    { id: 'fern_02', res: '1k', alphaCutout: true, role: 'Damp woodland ferns', usageLocations: ['Riverbanks', 'Bridge Piers', 'Shaded Alley Walls'] },
    { id: 'weed_plant_02', res: '1k', simplifyRatio: 0.35, alphaCutout: true, role: 'Cobblestone edge weeds & creepers', usageLocations: ['Wall Bases', 'Alley Curbs', 'Stone Steps'] },
    { id: 'wooden_bucket_01', res: '1k', role: 'Oak water bucket with iron bands', usageLocations: ['Central Square Well', 'Tavern Entrance', 'Riverbank'] },
    { id: 'wooden_ladder', res: '1k', role: 'Weathered wooden ladder', usageLocations: ['Alley Cottage Wall', 'Market Barn'] },
    { id: 'wooden_axe', res: '1k', role: 'Woodcutter iron-headed axe', usageLocations: ['Tree Stump Woodpile', 'Tavern Fireplace'] },
    { id: 'rusted_spade_01', res: '1k', simplifyRatio: 0.4, role: 'Weathered garden spade', usageLocations: ['Alley Corner', 'Garden Planter'] },
    { id: 'wicker_basket_01', res: '1k', simplifyRatio: 0.22, role: 'Woven market produce basket', usageLocations: ['Central Square Market Stalls', 'Tavern Pantry'] },
    { id: 'wine_bottles_01', res: '1k', simplifyRatio: 0.18, role: 'Dark glass tavern wine bottles', usageLocations: ['Tavern Bar Counter', 'Tavern Tables'] },
    { id: 'brass_goblets', res: '1k', simplifyRatio: 0.35, role: 'Medieval brass drinking goblets', usageLocations: ['Tavern Tables'] },
    { id: 'street_lamp_01', res: '2k', simplifyRatio: 0.22, role: 'Cast-iron European street lamppost', usageLocations: ['Town Entrance', 'Central Square', 'Bridge Approaches', 'Overlook Path'] },
    { id: 'street_lamp_02', res: '2k', simplifyRatio: 0.24, role: 'Wall-mounted wrought iron street lantern', usageLocations: ['Narrow Alleys', 'Tavern Facade', 'Entrance Arch'] },
    { id: 'Lantern_01', res: '1k', simplifyRatio: 0.18, role: 'Hanging iron oil lantern', usageLocations: ['Market Stalls', 'Stone Bridge', 'Tavern Porch'] },
    { id: 'wooden_lantern_01', res: '1k', role: 'Rustic wooden candle lantern', usageLocations: ['Tavern Tables', 'Cottage Doorsteps', 'Overlook Bench'] },
    { id: 'lantern_chandelier_01', res: '2k', role: 'Medieval wrought-iron chandelier', usageLocations: ['Tavern Interior Ceiling'] },
    { id: 'large_castle_door', res: '2k', role: 'Heavy iron-studded arched timber doors', usageLocations: ['Town Entrance Gate', 'Tavern Entry', 'Guildhall'] },
    { id: 'stone_fire_pit', res: '1k', role: 'Rough stone hearth & fire ring', usageLocations: ['Hillside Overlook', 'Village Outskirts Camp'] },
  ],
};

async function fetchBuffer(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(35_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
}

async function fetchFileMeta(id) {
  const p = path.join(CACHE_DIR, 'files', `${id}.json`);
  try {
    return JSON.parse(await fs.readFile(p, 'utf8'));
  } catch {
    const buf = await fetchBuffer(`https://api.polyhaven.com/files/${id}`);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, buf);
    return JSON.parse(buf.toString('utf8'));
  }
}

async function downloadIfMissing(url, destPath, expectedSize = 0) {
  try {
    const st = await fs.stat(destPath);
    if (st.size > 0 && (expectedSize === 0 || st.size === expectedSize)) return st.size;
  } catch {
    // download
  }
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  const buf = await fetchBuffer(url);
  const tmpPath = `${destPath}.part`;
  await fs.writeFile(tmpPath, buf);
  await fs.rename(tmpPath, destPath);
  return buf.length;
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

function pickFormat(resObj, prefer = ['jpg', 'png']) {
  if (!resObj) return null;
  for (const fmt of prefer) {
    if (resObj[fmt]?.url) return { fmt, ...resObj[fmt] };
  }
  const firstKey = Object.keys(resObj)[0];
  return firstKey ? { fmt: firstKey, ...resObj[firstKey] } : null;
}

function countTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      if (idx) tris += Math.floor(idx.getCount() / 3);
      else if (pos) tris += Math.floor(pos.getCount() / 3);
    }
  }
  return tris;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const downloadOnly = args.has('--download-only');
  const packOnly = args.has('--pack-only');
  const forceRepack = args.has('--force-repack');
  const doDownload = !packOnly;
  const doPack = !downloadOnly;

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  if (doPack) {
    await MeshoptEncoder.ready;
    await MeshoptSimplifier.ready;
    io.registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  }

  const catalogs = {
    hdris: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-hdris.json'), 'utf8')),
    textures: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-textures.json'), 'utf8')),
    models: JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'assets-models.json'), 'utf8')),
  };

  await fs.mkdir(path.join(OUT_ROOT, 'hdri'), { recursive: true });
  await fs.mkdir(path.join(OUT_ROOT, 'textures'), { recursive: true });
  await fs.mkdir(path.join(OUT_ROOT, 'models'), { recursive: true });
  await fs.mkdir(path.join(OUT_ROOT, 'previews'), { recursive: true });

  const manifest = {
    project: 'After the Rain — 雨后小镇',
    generatedAt: new Date().toISOString(),
    sourceAttribution:
      '3D assets from Poly Haven (https://polyhaven.com), free and CC0 thanks to donations: https://polyhaven.com/support-us',
    counts: {
      hdris: ASSET_PLAN.hdris.length,
      textures: ASSET_PLAN.textures.length,
      models: ASSET_PLAN.models.length,
    },
    hdris: [],
    textures: [],
    models: [],
  };

  // 1. Copy local preview thumbnails
  const copyPreview = async (type, id) => {
    const src = path.join(CACHE_DIR, 'previews', `${type}_${id}.png`);
    const dst = path.join(OUT_ROOT, 'previews', `${id}.png`);
    try {
      await fs.copyFile(src, dst);
    } catch {
      const meta = catalogs[type][id];
      const url = meta?.thumbnail_url || `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=384`;
      await downloadIfMissing(url, dst);
    }
    return `assets/previews/${id}.png`;
  };

  // 2. Download HDRIs
  if (doDownload) console.log(`\n[1/3] Downloading ${ASSET_PLAN.hdris.length} HDRIs...`);
  for (const item of ASSET_PLAN.hdris) {
    const meta = catalogs.hdris[item.id];
    const files = await fetchFileMeta(item.id);
    const hdrFile = files.hdri?.[item.res]?.hdr;
    if (!hdrFile) throw new Error(`No ${item.res} hdr for ${item.id}`);
    const outFile = path.join(OUT_ROOT, 'hdri', `${item.id}_${item.res}.hdr`);
    const size = doDownload ? await downloadIfMissing(hdrFile.url, outFile) : (await fs.stat(outFile)).size;
    const preview = await copyPreview('hdris', item.id);
    if (doDownload) console.log(`  HDRI ${item.id} (${item.res}): ${(size / 1e6).toFixed(2)} MB`);
    manifest.hdris.push({
      id: item.id,
      name: meta.name,
      type: 'hdri',
      source: 'Poly Haven',
      url: `https://polyhaven.com/a/${item.id}`,
      license: 'CC0 1.0',
      authors: Object.keys(meta.authors || {}),
      resolution: item.res.toUpperCase(),
      role: item.role,
      usageLocations: item.usageLocations,
      preview,
      file: `assets/hdri/${item.id}_${item.res}.hdr`,
      fileSizeBytes: size,
    });
  }

  // 3. Download PBR Textures
  if (doDownload) console.log(`\n[2/3] Downloading ${ASSET_PLAN.textures.length} PBR Texture Sets (2K)...`);
  await runPool(ASSET_PLAN.textures, 5, async (item) => {
    const meta = catalogs.textures[item.id];
    const files = await fetchFileMeta(item.id);
    const texDir = path.join(OUT_ROOT, 'textures', item.id);
    await fs.mkdir(texDir, { recursive: true });

    const localMaps = {};
    let totalBytes = 0;
    const mapSpec = [
      ['diffuse', 'Diffuse', item.res],
      ['normal', 'nor_gl', item.res],
      ['arm', 'arm', item.res],
    ];
    if (item.disp) mapSpec.push(['displacement', 'Displacement', '1k']);

    for (const [key, apiKey, res] of mapSpec) {
      const picked = pickFormat(files[apiKey]?.[res], ['jpg', 'png']);
      if (!picked) {
        console.warn(`  [warn] missing ${apiKey}@${res} for ${item.id}`);
        continue;
      }
      const fname = `${key}.${picked.fmt}`;
      const fpath = path.join(texDir, fname);
      const size = doDownload ? await downloadIfMissing(picked.url, fpath, picked.size || 0) : (await fs.stat(fpath)).size;
      localMaps[key] = `assets/textures/${item.id}/${fname}`;
      totalBytes += size;
    }

    const preview = await copyPreview('textures', item.id);
    if (doDownload) console.log(`  TEX  ${item.id}: ${(totalBytes / 1e6).toFixed(2)} MB [${Object.keys(localMaps).join(',')}]`);

    manifest.textures.push({
      id: item.id,
      name: meta.name,
      type: 'texture',
      source: 'Poly Haven',
      url: `https://polyhaven.com/a/${item.id}`,
      license: 'CC0 1.0',
      authors: Object.keys(meta.authors || {}),
      categories: meta.categories || [],
      resolution: item.res.toUpperCase(),
      realWorldDimensionsMm: meta.dimensions || [2000, 2000],
      role: item.role,
      usageLocations: item.usageLocations,
      preview,
      maps: localMaps,
      fileSizeBytes: totalBytes,
    });
  });

  // 4. Download & Optimize 3D Models -> Meshopt GLB
  console.log(
    `\n[3/3] ${doDownload ? 'Downloading' : ''}${doDownload && doPack ? ' & ' : ''}${doPack ? 'Packing' : ''} ${ASSET_PLAN.models.length} 3D Models...`
  );
  await runPool(ASSET_PLAN.models, doDownload ? 5 : 4, async (item) => {
    const meta = catalogs.models[item.id];
    const files = await fetchFileMeta(item.id);
    const gltfEntry = files.gltf?.[item.res]?.gltf;
    if (!gltfEntry) throw new Error(`No gltf@${item.res} for ${item.id}`);

    const rawDir = path.join(RAW_MODELS_DIR, `${item.id}_${item.res}`);
    const gltfPath = path.join(rawDir, `${item.id}.gltf`);
    const outGlb = path.join(OUT_ROOT, 'models', `${item.id}.glb`);
    const preview = await copyPreview('models', item.id);

    if (doDownload) {
      await fs.mkdir(rawDir, { recursive: true });
      await downloadIfMissing(gltfEntry.url, gltfPath, gltfEntry.size || 0);
      let rawBytes = 0;
      for (const [relPath, fInfo] of Object.entries(gltfEntry.include || {})) {
        const dest = path.join(rawDir, relPath);
        rawBytes += await downloadIfMissing(fInfo.url, dest, fInfo.size || 0);
      }
      console.log(`  DL   ${item.id} (${item.res}): ${(rawBytes / 1e6).toFixed(2)} MB`);
    }

    if (!doPack) return;

    let alreadyPacked = false;
    if (!forceRepack || !item.simplifyRatio) {
      try {
        const st = await fs.stat(outGlb);
        if (st.size > 1000) alreadyPacked = true;
      } catch {
        // pack
      }
    }

    if (!alreadyPacked) {
      const doc = await io.read(gltfPath);
      const rawTris = countTriangles(doc);

      if (item.simplifyRatio && item.simplifyRatio < 1) {
        await doc.transform(
          weld({ tolerance: 0.0005 }),
          simplify({ simplifier: MeshoptSimplifier, ratio: item.simplifyRatio, error: 0.008 })
        );
      }

      if (!item.alphaCutout) {
        for (const tex of doc.getRoot().listTextures()) {
          const mime = tex.getMimeType();
          const img = tex.getImage();
          if (mime === 'image/png' && img && img.byteLength > 350_000) {
            const tmpIn = path.join(rawDir, `_tmp_${(tex.getName() || 'tex').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`);
            const tmpOut = tmpIn.replace(/\.png$/, '.jpg');
            await fs.writeFile(tmpIn, img);
            try {
              execFileSync('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '86', tmpIn, '--out', tmpOut], {
                stdio: 'pipe',
              });
              const jpgBuf = await fs.readFile(tmpOut);
              if (jpgBuf.byteLength < img.byteLength) {
                tex.setImage(jpgBuf);
                tex.setMimeType('image/jpeg');
              }
            } catch {
              // keep png
            } finally {
              await fs.rm(tmpIn, { force: true });
              await fs.rm(tmpOut, { force: true });
            }
          }
        }
      }

      await doc.transform(dedup(), prune(), quantize());
      doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
        method: EXTMeshoptCompression.EncoderMethod.FILTER,
      });

      await io.write(outGlb, doc);
      const outTris = countTriangles(doc);
      const st = await fs.stat(outGlb);
      console.log(
        `  PACK ${item.id} (${item.res}): ${rawTris} -> ${outTris} tris | ${(st.size / 1e6).toFixed(2)} MB`
      );
    } else {
      const st = await fs.stat(outGlb);
      console.log(`  PACK ${item.id} (cached): ${(st.size / 1e6).toFixed(2)} MB`);
    }

    const st = await fs.stat(outGlb);
    manifest.models.push({
      id: item.id,
      name: meta.name,
      type: 'model',
      source: 'Poly Haven',
      url: `https://polyhaven.com/a/${item.id}`,
      license: 'CC0 1.0',
      authors: Object.keys(meta.authors || {}),
      categories: meta.categories || [],
      resolution: item.res.toUpperCase(),
      sourcePolycount: meta.polycount || 0,
      role: item.role,
      usageLocations: item.usageLocations,
      preview,
      file: `assets/models/${item.id}.glb`,
      fileSizeBytes: st.size,
      compression: 'EXT_meshopt_compression + KHR_mesh_quantization',
    });
  });

  if (!doPack) {
    console.log('\n=== RAW DOWNLOAD COMPLETE ===');
    return;
  }

  // Sort manifest deterministically matching ASSET_PLAN order
  const orderMap = (arr) => new Map(arr.map((x, i) => [x.id, i]));
  const texOrder = orderMap(ASSET_PLAN.textures);
  const mdlOrder = orderMap(ASSET_PLAN.models);
  manifest.textures.sort((a, b) => (texOrder.get(a.id) ?? 999) - (texOrder.get(b.id) ?? 999));
  manifest.models.sort((a, b) => (mdlOrder.get(a.id) ?? 999) - (mdlOrder.get(b.id) ?? 999));

  const totalBytes =
    manifest.hdris.reduce((s, a) => s + a.fileSizeBytes, 0) +
    manifest.textures.reduce((s, a) => s + a.fileSizeBytes, 0) +
    manifest.models.reduce((s, a) => s + a.fileSizeBytes, 0);
  manifest.totalAssetsSizeMB = Number((totalBytes / 1e6).toFixed(2));

  const manifestJson = JSON.stringify(manifest, null, 2);
  await fs.writeFile(path.join(OUT_ROOT, 'assets-manifest.json'), manifestJson, 'utf8');
  await fs.writeFile(path.join(PROJECT_ROOT, 'assets-manifest.json'), manifestJson, 'utf8');

  console.log('\n=== ASSET PIPELINE COMPLETE ===');
  console.log(`HDRIs: ${manifest.hdris.length} | PBR Textures: ${manifest.textures.length} | 3D Models: ${manifest.models.length}`);
  console.log(`Total optimized local assets: ${manifest.totalAssetsSizeMB} MB`);
  console.log('Wrote public/assets/assets-manifest.json and assets-manifest.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
