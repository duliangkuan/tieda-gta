import { readFile, writeFile, mkdir, mkdtemp, rename, unlink, rmdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { build as esbuild } from 'esbuild';
import { encodeMeshGroup, withGateForecourt } from './build-model.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (relative, options) => readFile(path.join(root, relative), options);
// Templates and notices are embedded verbatim in the artifact. Normalize text from
// Windows checkouts so the same source produces the same payload as an LF archive.
const text = async (relative) => (await read(relative, 'utf8')).replace(/\r\n?/g, '\n');
const gzip64 = (data) => gzipSync(data, { level: 8 }).toString('base64');
const block = (id, data) => `<script type="application/octet-stream" id="${id}">${data}</script>`;

function replaceOnce(template, token, substitution) {
  const i = template.indexOf(token);
  if (i < 0 || template.indexOf(token, i + token.length) >= 0)
    throw new Error(`Expected exactly one ${token} placeholder`);
  return template.slice(0, i) + substitution + template.slice(i + token.length);
}

async function bundle(entry) {
  const result = await esbuild({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    charset: 'utf8',
    legalComments: 'inline',
  });
  return result.outputFiles[0].contents;
}

function boot(id, errorLabel) {
  return `<script>(async()=>{try{const b=Uint8Array.from(atob(document.getElementById('${id}').textContent.trim()),c=>c.charCodeAt(0));const src=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();const s=document.createElement('script');s.textContent=src;document.body.append(s)}catch(e){document.getElementById('${errorLabel}').textContent='请用支持 WebGL 和 gzip 解压的新版浏览器打开。'+e.message}})();</script>`;
}

async function credits() {
  const sections = await Promise.all(
    [
      'LICENSE',
      'docs/ATTRIBUTION.md',
      'data/NOTICE.md',
      'node_modules/three/LICENSE',
      'LICENSES/Earcut-ISC.txt',
    ].map(text)
  );
  const lines = [
    '铁大版GTA · https://github.com/duliangkuan/tieda-gta',
    sections[0],
    sections[1],
    sections[2],
    'Three.js r160 · MIT · https://threejs.org/',
    sections[3],
    'Earcut · ISC · https://github.com/mapbox/earcut',
    sections[4],
  ];
  return `<script type="text/plain" id="licenses">${lines.join('\n\n').replace(/<\/script/gi, '<\\/script')}</script>`;
}

async function campus(notices) {
  const [rawTour, rawMeshes, template, css, runtime, atlas, sky] = await Promise.all([
    text('data/campus/main-tour.json'),
    read('data/campus/main-meshes.json.gz'),
    text('src/campus-game/index.html'),
    text('src/campus-game/style.css'),
    bundle('src/campus-game/game.js'),
    read('src/campus-game/assets/surface-atlas.jpg'),
    read('src/campus-game/assets/sky-upper.jpg'),
  ]);
  const geometry = JSON.parse(gunzipSync(rawMeshes).toString('utf8'));
  const tour = withGateForecourt(JSON.parse(rawTour), geometry.materials);
  const materialCount = Object.keys(geometry.materials).length;
  if (!materialCount || materialCount > 256) throw new Error('Unsupported mesh material table');
  const groups = new Map();
  for (const obj of geometry.items) {
    const key = obj.part === '室内' ? obj.uid : 'outdoor';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(obj);
  }
  for (const key of ['outdoor', ...tour.buildings.map((b) => b.uid)]) {
    if (!groups.has(key)) throw new Error(`Missing mesh group ${key}`);
  }
  const payload = [block('tour-data', gzip64(JSON.stringify(tour)))];
  for (const [key, meshes] of groups) {
    payload.push(block('bin-' + key, gzip64(encodeMeshGroup(meshes, materialCount))));
  }
  payload.push(
    block('stone-textures', atlas.toString('base64')),
    block('game-sky-image', sky.toString('base64')),
    notices,
    block('game-js', gzip64(runtime)),
    boot('game-js', 'loadText')
  );
  return replaceOnce(replaceOnce(template, '/* STYLES */', css), '<!-- GAME -->', payload.join('\n'));
}

async function starport(embeddedCampus, notices) {
  const [template, css, runtime, amber, aurora] = await Promise.all([
    text('src/starport/index.html'),
    text('src/starport/style.css'),
    bundle('src/starport/main.js'),
    read('src/starport/assets/atom-thumb.jpg'),
    read('src/starport/assets/hydrogen-thumb.jpg'),
  ]);
  const payload = [
    block('campus-data', gzip64(embeddedCampus)),
    block('thumb-atom', amber.toString('base64')),
    block('thumb-hydrogen', aurora.toString('base64')),
    notices,
    block('star-js', gzip64(runtime)),
    boot('star-js', 'loadNote'),
  ];
  return replaceOnce(replaceOnce(template, '/* CSS */', css), '<!-- PAYLOAD -->', payload.join('\n'));
}

const notices = await credits();
const campusHtml = await campus(notices);
const starportHtml = await starport(campusHtml, notices);
const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });
const staging = await mkdtemp(path.join(dist, '.build-'));
try {
  for (const [name, html] of [
    ['campus.html', campusHtml],
    ['index.html', starportHtml],
  ]) {
    await writeFile(path.join(staging, name), html, 'utf8');
  }
  for (const name of ['campus.html', 'index.html'])
    await rename(path.join(staging, name), path.join(dist, name));
} finally {
  // Only these two known files can exist here. Other dist/ contents are never removed.
  for (const name of ['campus.html', 'index.html'])
    await unlink(path.join(staging, name)).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
  await rmdir(staging);
}
console.log(
  `Built dist/index.html (${Buffer.byteLength(starportHtml).toLocaleString()} bytes) and dist/campus.html (${Buffer.byteLength(campusHtml).toLocaleString()} bytes).`
);
