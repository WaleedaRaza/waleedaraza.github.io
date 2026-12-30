// Rewrites the plain pages (blawg/index.html's plain part and blawg/read/*.html) from the files on disk.
//   node tools/blawg/build_static.mjs           write them
//   node tools/blawg/build_static.mjs --check   exit 1 if any is out of date
// The editor does the same on every save (blawg/editor/static.js).
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
import { staticFiles, READ } from '../../blawg/editor/static.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
export function build(root = ROOT) {
  const r = (p) => fs.readFileSync(path.join(root, p), 'utf8'), win = {}; vm.runInNewContext(r('blawg/app/md.js'), { window: win });
  const text = {}, md = {};
  for (const n of ['groups', 'pieces', 'site', 'sections', 'investigations']) { const p = 'blawg/data/' + n + '.json'; if (fs.existsSync(path.join(root, p))) text[p] = r(p); }
  for (const p of JSON.parse(text['blawg/data/pieces.json'])) { const f = 'blawg/pieces/' + p.id + '.md'; if (p.body && fs.existsSync(path.join(root, f))) md[p.id] = r(f); }
  return staticFiles({ text, md }, win.BlawgMD.render, r('blawg/index.html'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = build(), check = process.argv.includes('--check'), stale = [];
  const dir = path.join(ROOT, READ), have = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => READ + f) : [];
  for (const [p, html] of Object.entries(files)) { const f = path.join(ROOT, p); if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== html) { stale.push(p); if (!check) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); } } }
  for (const p of have) if (!(p in files)) { stale.push(p + ' (gone)'); if (!check) fs.unlinkSync(path.join(ROOT, p)); }
  console.log((check ? 'out of date: ' : 'wrote: ') + (stale.length ? stale.join(', ') : 'nothing') + ' (' + (Object.keys(files).length - 1) + ' reading pages)');
  if (check && stale.length) process.exit(1);
}
