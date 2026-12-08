#!/usr/bin/env node
/* Renders the ASCII art pieces to video for the blog's TV (the blog plays these; it no longer draws the art live).

     node tools/blawg/render_media.js                 every piece in assets/ascii/catalog.js
     node tools/blawg/render_media.js LabV2.helmet …  only these
     options: --jobs N (default 4)  --keep (keep the frame folders)

   For each piece: blawg/media/<id>/loop.mp4 (H.264, 1200px wide, 24 frames a second, no sound) and poster.jpg (the clip's first frame),
   and blawg/media/index.json: { "<catalog key>": { title, dir, w, h, seconds, loop } }.
   A looping piece is 8 seconds, taken from the scene's seconds 2 to 11 with its last second cross-faded into its first, so the loop has no jump.
   The two trees are stories, not loops: they play once (the fall) and hold on the last frame.
   Needs: playwright (Chromium) and ffmpeg with libx264. Serves the repo itself on a local port. */
const { chromium } = require('playwright');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..'), OUT = path.join(ROOT, 'blawg', 'media');
const FPS = 24, SCALE = 1.5;                       // 800 css px wide x 1.5 = 1200 px
const STORY = { 'Tree.redwood': [1.9, 13.9], 'Tree.oak': [1.9, 13.9] };   // [from, to] in scene seconds, played once
const LOOP = [2, 11];                              // 9 seconds captured -> 8 second loop
const args = process.argv.slice(2), jobs = +(args.includes('--jobs') ? args[args.indexOf('--jobs') + 1] : 4), keep = args.includes('--keep');
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--jobs');
const slug = (key) => key.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();

function catalogKeys() { const win = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/ascii/catalog.js'), 'utf8'), { window: win, document: {} }); return win.AsciiCatalog.list; }
function serve() { const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.css': 'text/css' };
  const srv = http.createServer((req, res) => { const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv))); }
const ff = (a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);

async function renderOne(browser, base, key) {
  const story = STORY[key], [from, to] = story || LOOP, dir = path.join(OUT, slug(key)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blawg-' + slug(key) + '-'));
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: SCALE });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '/tools/blawg/render_media.html');
  if (!(await page.evaluate((k) => window.mountPiece(k), key))) throw new Error(key + ': the scene did not register a render function');
  const el = page.locator('#s'); let n = 0;
  for (let i = 0; i <= Math.round(to * FPS); i++) {                 // every frame is stepped from 0 so simulations arrive in the right state
    await page.evaluate(([t, dt]) => window.step(t, dt), [i / FPS, 1 / FPS]);
    if (i >= Math.round(from * FPS) && i < Math.round(to * FPS)) await el.screenshot({ path: path.join(tmp, String(n++).padStart(5, '0') + '.png') });
  }
  await page.close();
  if (errs.length) throw new Error(key + ': ' + errs[0]);
  fs.mkdirSync(dir, { recursive: true });
  const mp4 = path.join(dir, 'loop.mp4'), jpg = path.join(dir, 'poster.jpg'), even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  const enc = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4];
  const src = ['-framerate', String(FPS), '-i', path.join(tmp, '%05d.png')];
  if (story) ff([...src, '-vf', even, ...enc]);
  else { const L = to - from;   /* [1, L-1] as it is, then the last second fading into the first: the end of the clip meets its start */
    ff([...src, '-filter_complex', `[0:v]${even},split=3[a][b][c];[a]trim=0:1,setpts=PTS-STARTPTS[a1];[b]trim=1:${L - 1},setpts=PTS-STARTPTS[b1];[c]trim=${L - 1}:${L},setpts=PTS-STARTPTS[c1];[c1][a1]xfade=transition=fade:duration=1:offset=0[x];[b1][x]concat=n=2:v=1[v]`, '-map', '[v]', ...enc]); }
  ff(['-i', mp4, '-frames:v', '1', '-q:v', '5', jpg]);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0:s=,', mp4]).toString().trim().split(/[,\n]/).map(Number);
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
  return { dir: slug(key), w: probe[0], h: probe[1], seconds: Math.round(probe[2] * 10) / 10, loop: !story, kb: Math.round(fs.statSync(mp4).size / 1024), posterKb: Math.round(fs.statSync(jpg).size / 1024) };
}

(async () => {
  const cat = catalogKeys(), all = cat.map((e) => e.key), TITLE = {}; cat.forEach((e) => { TITLE[e.key] = e.title; });
  const keys = args.includes('--index') ? [] : only.length ? only : all;   /* --index: only rewrite index.json (titles, order) */
  for (const k of keys) if (!all.includes(k)) { console.error('unknown piece ' + k); process.exit(1); }
  const srv = await serve(), base = 'http://127.0.0.1:' + srv.address().port, browser = keys.length ? await chromium.launch() : { close() {} };
  fs.mkdirSync(OUT, { recursive: true });
  const idxFile = path.join(OUT, 'index.json'), index = fs.existsSync(idxFile) ? JSON.parse(fs.readFileSync(idxFile, 'utf8')) : {}, failed = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, keys.length)) }, async () => { while (next < keys.length) { const key = keys[next++], t0 = Date.now();
    try { const r = await renderOne(browser, base, key); index[key] = { dir: r.dir, w: r.w, h: r.h, seconds: r.seconds, loop: r.loop }; console.log(`${key.padEnd(28)} ${r.w}x${r.h} ${r.seconds}s  mp4 ${r.kb} KB  poster ${r.posterKb} KB  (${Math.round((Date.now() - t0) / 1000)}s)`); }
    catch (e) { failed.push(key); console.error('FAILED ' + key + ': ' + e.message); } } }));
  /* pick up any finished clip that is on disk but not in the index yet */
  for (const e of cat) { const d = path.join(OUT, slug(e.key)); if (index[e.key] || !fs.existsSync(path.join(d, 'loop.mp4')) || !fs.existsSync(path.join(d, 'poster.jpg'))) continue;
    try { const pr = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0:s=,', path.join(d, 'loop.mp4')]).toString().trim().split(/[,\n]/).map(Number);
      if (pr[0] && pr[2]) index[e.key] = { dir: slug(e.key), w: pr[0], h: pr[1], seconds: Math.round(pr[2] * 10) / 10, loop: !STORY[e.key] }; } catch (err) {} }
  const ordered = {}; for (const k of all) if (index[k] && fs.existsSync(path.join(OUT, index[k].dir, 'loop.mp4'))) ordered[k] = Object.assign({ title: TITLE[k] }, index[k]);
  fs.writeFileSync(idxFile, JSON.stringify(ordered, null, 1) + '\n');
  await browser.close(); srv.close();
  console.log(`${Object.keys(ordered).length} of ${all.length} pieces in ${path.relative(ROOT, idxFile)}` + (failed.length ? `; FAILED: ${failed.join(', ')}` : ''));
  process.exit(failed.length ? 1 : 0);
})();
