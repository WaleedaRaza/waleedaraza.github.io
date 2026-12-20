// The plain pages: the blog's words as ordinary HTML, readable with no script at all.
//   blawg/index.html      the part between <!--plain:start--> and <!--plain:end--> (intro, sections, every shown piece as a link)
//   blawg/read/<id>.html  one page per shown piece
// Only what the reader shows goes in: live pieces in sections that are not hidden. Every save rewrites them (editor and reader edit
// mode); `node tools/blawg/build_static.mjs` does the same from the files on disk.
export const START = '<!--plain:start-->', END = '<!--plain:end-->';
export const READ = 'blawg/read/';
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const akey = (t) => String(t || '').toLowerCase().replace(/^[^a-z0-9]+/, '');

const CSS = 'html{background:#060609;color:#dcdce6;-webkit-text-size-adjust:100%}body{margin:0 auto;max-width:720px;padding:18px 18px 60px;font:19px/1.62 Georgia,"Times New Roman",serif}'
  + 'a{color:#ff6b35}h1,h2,h3{font-family:Helvetica,Arial,sans-serif;color:#f4f4f8;line-height:1.2}h1{font-size:32px;margin:.5em 0 .3em}'
  + '.k{font:12px/1.4 Menlo,Consolas,monospace;letter-spacing:.1em;text-transform:uppercase;color:#8a8a9c}.k a{color:#8a8a9c}.d{color:#a8a8b8;font-style:italic}'
  + 'img{max-width:100%;height:auto;display:block;margin:1.1em auto}blockquote{margin:1em 0;padding-left:16px;border-left:2px solid #00d4aa;color:#b8b8c6}'
  + 'mark{background:#7a3a22;color:#fff;padding:0 .14em}.tblw{overflow-x:auto;margin:1.3em 0;border:1px solid #2c2c3d}table{border-collapse:collapse;width:100%;font-size:.9em;line-height:1.5}'
  + 'th{font:600 12px Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;text-align:left;padding:10px 12px;border-bottom:1px solid #ff6b35}td{padding:10px 12px;vertical-align:top;border-top:1px solid #2c2c3d}'
  + 'hr{border:0;border-top:1px solid #2c2c3d;margin:2em 0}.pn{margin-top:2.4em;padding-top:1em;border-top:1px solid #2c2c3d;font-size:17px}.pn a{display:block;margin:.4em 0}code{font-size:.85em}';

// ser: what model.serialize returns ({ text: {path: json text}, md: {id: body} }); render: the reader's BlawgMD.render;
// indexHtml: the current blawg/index.html, or null to leave that file alone. Returns {path: html}.
export function staticFiles(ser, render, indexHtml) {
  const J = (name, d) => { try { return JSON.parse(ser.text['blawg/data/' + name + '.json'] || 'null') || d; } catch (e) { return d; } };
  const groups = J('groups', []).filter((g) => !g.hidden).sort((a, b) => a.order - b.order), GI = {};
  groups.forEach((g) => { GI[g.id] = g; });
  const site = J('site', {}), intros = (J('sections', {}).intros) || {};
  const live = J('pieces', []).filter((p) => p.state === 'live' && GI[p.group]).sort((a, b) => (GI[a.group].order - GI[b.group].order) || (akey(a.title) < akey(b.title) ? -1 : akey(a.title) > akey(b.title) ? 1 : 0));
  const LIVE = {}; live.forEach((p) => { LIVE[p.id] = p; });
  const md = (text, pre) => render(text || '', { piece: (id) => (LIVE[id] ? pre + id + '.html' : null) });
  const out = {};

  live.forEach((p) => {
    const g = GI[p.group], sibs = live.filter((x) => x.group === p.group), i = sibs.indexOf(p), prev = sibs[i - 1], next = sibs[i + 1];
    const body = md(ser.md[p.id], '').replace(/(<img[^>]* src=")(?!https?:|\/|\.\.\/)/g, '$1../');
    out[READ + p.id + '.html'] = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(p.title) + ' · Blawg</title>\n'
      + (p.desc ? '<meta name="description" content="' + esc(p.desc) + '">\n' : '') + '<style>' + CSS + '</style>\n</head>\n<body>\n'
      + '<p class="k"><a href="../">← Blawg</a> · ' + esc(g.name) + '</p>\n<h1>' + esc(p.title) + '</h1>\n' + (p.desc ? '<p class="d">' + esc(p.desc) + '</p>\n' : '')
      + body + '\n<div class="pn">' + (next ? '<a href="' + next.id + '.html">Next: ' + esc(next.title) + ' →</a>' : '') + (prev ? '<a href="' + prev.id + '.html">← Previous: ' + esc(prev.title) + '</a>' : '')
      + '<a href="../">All pieces</a><a href="../#p=' + p.id + '">Open this in the full blog</a></div>\n</body>\n</html>\n';
  });

  if (indexHtml != null) {
    const a = indexHtml.indexOf(START), b = indexHtml.indexOf(END);
    if (a >= 0 && b > a) {
      let h = '<div id="plain" class="wide"><div class="body">\n' + md(site.intro, 'read/') + '\n';
      groups.forEach((g) => {
        const mine = live.filter((p) => p.group === g.id); if (!mine.length && !(intros[g.id] || '').trim()) return;
        h += '<h2>' + esc(g.name) + '</h2>\n' + ((intros[g.id] || '').trim() ? md(intros[g.id], 'read/') + '\n' : '');
        if (mine.length) h += '<ul>' + mine.map((p) => '<li><a href="read/' + p.id + '.html">' + esc(p.title) + '</a>' + (p.desc ? '<br><span class="pd">' + esc(p.desc) + '</span>' : '') + '</li>').join('\n') + '</ul>\n';
      });
      out['blawg/index.html'] = indexHtml.slice(0, a + START.length) + h + '</div></div>' + indexHtml.slice(b);
    }
  }
  return out;
}

async function blobSha(text) {
  const bytes = new TextEncoder().encode(text), head = new TextEncoder().encode('blob ' + bytes.length + '\0'), all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', all))).map((x) => x.toString(16).padStart(2, '0')).join('');
}
// What a save has to do to bring the repo's plain pages in line: { writes: {path: html}, deletes: [path] }. shas: {path: git blob sha} of the repo now.
export async function staticChanges(files, shas) {
  const writes = {};
  for (const p of Object.keys(files)) if (shas[p] !== await blobSha(files[p])) writes[p] = files[p];
  const deletes = Object.keys(shas).filter((p) => p.startsWith(READ) && /\.html$/.test(p) && !(p in files));
  return { writes, deletes };
}
