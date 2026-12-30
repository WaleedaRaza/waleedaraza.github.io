// The plain pages: the blog's words as ordinary HTML, readable with no script at all.
//   blawg/index.html      the part between <!--plain:start--> and <!--plain:end--> (Hi, Core Collections and Entries)
//   blawg/read/<id>.html  one page per shown piece and a shared investigations page
// Only what the reader shows goes in. Legacy hidden groups stay hidden. Every save rewrites these pages (editor and reader edit
// mode); `node tools/blawg/build_static.mjs` does the same from the files on disk.
import { corePieces, publicInvestigations, sections, videoId, validDemo, IMG_RE } from './model.js';

export const START = '<!--plain:start-->', END = '<!--plain:end-->';
export const READ = 'blawg/read/';
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const GUTTERS = 'padding-left:max(16px,4vw,env(safe-area-inset-left,0px));padding-right:max(16px,4vw,env(safe-area-inset-right,0px))';
const CSS = 'html{background:#060609;color:#dcdce6;-webkit-text-size-adjust:100%}body{margin:0;padding:18px 16px 60px;font:19px/1.62 Georgia,"Times New Roman",serif;overflow-wrap:anywhere;' + GUTTERS + '}'
  + 'a{color:#ff6b35}h1,h2,h3{font-family:Helvetica,Arial,sans-serif;color:#f4f4f8;line-height:1.2}h1{font-size:clamp(25px,2.4vw,32px);margin:.5em 0 .3em}pre{overflow-x:auto}'
  + '.k{font:12px/1.4 Menlo,Consolas,monospace;letter-spacing:.1em;text-transform:uppercase;color:#8a8a9c}.k a{color:#8a8a9c}.d{color:#a8a8b8;font-style:italic}'
  + 'img{max-width:100%;height:auto;display:block;margin:1.1em auto}blockquote{margin:1em 0;padding-left:16px;border-left:2px solid #00d4aa;color:#b8b8c6}'
  + 'mark{background:#7a3a22;color:#fff;padding:0 .14em}.tblw{overflow-x:auto;margin:1.3em 0;border:1px solid #2c2c3d}table{border-collapse:collapse;width:100%;font-size:.9em;line-height:1.5}'
  + 'th{font:600 12px Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;text-align:left;padding:10px 12px;border-bottom:1px solid #ff6b35}td{padding:10px 12px;vertical-align:top;border-top:1px solid #2c2c3d}'
  + 'hr{border:0;border-top:1px solid #2c2c3d;margin:2em 0}.pn{margin-top:2.4em;padding-top:1em;border-top:1px solid #2c2c3d;font-size:17px}.pn a{display:block;margin:.4em 0}code{font-size:.85em}';

// Keep links in plain pages usable without the JavaScript router.
function investigationsPage(page, body, live) {
  const css = 'details[id],.plain-question{border-top:1px solid #2c2c3d}summary,.plain-question{margin:0;padding:.45em 0;font:16px/1.35 Helvetica,Arial,sans-serif}summary{cursor:pointer}summary::marker,details[open]>summary{color:#00d4aa}details:target{border-color:#ff6b35}.plain-type{margin-top:1.2em}.plain-type>summary h2{display:inline;margin:0;font-size:19px}';
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Entries · Blawg</title>\n'
    + '<style>' + CSS + css + '</style>\n</head>\n<body>\n<main>\n<p class="k"><a href="../">← Blawg</a> · <a href="../#entries">Entries</a></p>\n'
    + '<h1>Entries</h1>\n' + investigationEntries(page, body, live, false)
    + '<p class="pn"><a href="../#collections">Core Collections</a></p>\n</main>\n</body>\n</html>\n';
}

function readLink(href, title) {
  return '<a class="plain-read" href="' + href + '" aria-label="Read ' + esc(title) + '">Read →</a>';
}

function investigationEntries(page, body, live, home) {
  let html = body(page.intro) + '\n';
  const groups = [];
  if (page.entries.some((entry) => !entry.question && videoId(entry.video))) html += '<p><a href="https://www.youtube.com/@Wuddha1881">Wuddha on YouTube</a></p>\n';
  for (const section of sections) {
    const entries = page.entries.filter((entry) => entry.section === section).sort((a, b) => a.order - b.order);
    if (!entries.length) continue;
    let group = '<details class="plain-type" open style="order:' + groups.length + '"><summary><h2>' + esc(section) + '</h2></summary>\n';
    for (const entry of entries) {
      const id = encodeURIComponent(entry.id);
      const anchor = 'investigations&amp;entry=' + id;
      const target = home ? anchor : esc(entry.id);
      const title = home ? '<span id="entries&amp;entry=' + id + '">' + esc(entry.title) + '</span>' : esc(entry.title);
      if (entry.question === true) {
        group += '<p class="plain-question" id="' + target + '">' + title + '</p>\n';
        continue;
      }
      if (entry.previewOnly === true) {
        group += '<details id="' + target + '"' + (home ? '' : ' open') + '><summary>' + title + '</summary>\n'
          + body(entry.excerpt) + '\n</details>\n';
        continue;
      }
      const links = [];
      for (const link of entry.links) {
        if (!Object.hasOwn(live, link.id)) continue;
        links.push('<a class="plink" href="' + (home ? 'read/' : '') + esc(link.id) + '.html">' + esc(link.label || live[link.id].title) + '</a>');
      }
      if (videoId(entry.video)) links.push('<a href="' + esc(entry.video) + '">Watch the video essay</a>');
      if (validDemo(entry.demo)) links.push('<a href="' + esc(entry.demo) + '">Open demonstration</a>');
      const text = home && entry.excerpt?.trim() ? entry.excerpt : entry.body;
      const content = body(text) + (links.length ? '\n<p>' + links.join(' · ') + '</p>' : '');
      if (home) {
        group += '<div class="plain-piece"><details id="' + target + '"><summary>' + title + '</summary>\n'
          + '<div class="plain-preview" role="region" tabindex="0" aria-label="' + esc(entry.title) + '">' + content + '</div></details>'
          + readLink('read/investigations.html#' + id, entry.title) + '</div>\n';
      } else {
        // A fragment scrolls to a disclosure but does not necessarily expand it.
        group += '<details id="' + target + '" open><summary>' + title + '</summary>\n' + content
          + '\n<p class="k"><a href="../#' + anchor + '">Back to Entries</a></p>\n</details>\n';
      }
    }
    groups.push(group + '</details>\n');
  }
  if (!home || groups.length < 2) return html + groups.join('');
  // Opening a long entry must not shift another column. On narrow screens
  // display:contents flattens the stacks and order restores the section order.
  const column = parity => '<div>' + groups.filter((_, i) => i % 2 === parity).join('') + '</div>';
  return html + '<div class="plain-columns">' + column(0) + column(1) + '</div>\n';
}

// As in app/core.js, an explicit preview takes priority over the first two blocks.
function plainPiece(p, text, render) {
  const href = 'read/' + esc(p.id) + '.html', title = esc(p.title);
  const copy = (p.corePreview ?? p.desc ?? '').trim() || (!p.locked && p.body && text ? text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)
    .filter(block => block.trim() && !/^#{1,4} [^\n]+$|^---+$/.test(block.trim())).slice(0, 2).join('\n\n') : '');
  const preview = render(copy, 'read/');
  const src = IMG_RE.test(p.img) ? p.img.slice('blawg/'.length) : '';
  const read = readLink(href, p.title);
  if (!preview && !src) return '<li class="plain-piece"><span class="plain-title">' + title + '</span>' + read + '</li>';
  const topics = [p.type, ...(p.tags || [])].filter(Boolean).map(esc).join(' · ');
  return '<li class="plain-piece"><details><summary>' + title + '</summary>'
    + (topics ? '<p class="k">' + topics + '</p>' : '')
    + '<div class="plain-preview" role="region" tabindex="0" aria-label="' + title + '">'
    + (src && !preview.includes('src="' + src + '"') ? '<img class="thumbnail" loading="lazy" src="' + src + '" alt="">' : '')
    + preview + '</div></details>' + read + '</li>';
}

// Standard disclosures keep the complete directory usable without scripts.
const HOME_STYLE = '<style>'
  + '#plain{max-width:none;' + GUTTERS + '}#plain .body{overflow-wrap:anywhere;font-size:18px}#plain [id]{scroll-margin-top:80px}'
  + '#plain .plain-hi{max-height:min(34vh,16rem);overflow-y:auto;padding-right:.5em}#plain .plain-hi>:first-child{margin-top:0}'
  + '#plain summary,#plain .plain-question{margin:0;padding:.38em 0;font:500 16px/1.35 var(--sans)}'
  + '#plain summary{cursor:pointer}#plain summary::marker,#plain details[open]>summary{color:var(--teal)}'
  + '#plain .plain-question{padding-left:1em;color:var(--ink2)}#plain details:target>summary,#plain summary span:target,#plain .plain-question:target{color:var(--orange)}'
  + '@media(min-width:820px){#plain .plain-directory{display:grid;grid-template-columns:minmax(330px,36fr) minmax(0,64fr);gap:3vw;align-items:start}}'
  + '#plain .plain-core>ol{list-style:none;padding:0;margin:.4em 0 0;max-height:clamp(28rem,70vh,56rem);overflow:auto;scrollbar-width:thin}#plain .plain-core>ol>li{border-top:1px solid var(--line2);margin:0}'
  + '#plain .plain-piece{position:relative;--row:40px}#plain .plain-piece summary,#plain .plain-title{padding:.6em 70px .6em 0;min-height:var(--row);font:500 15.5px/1.3 var(--sans)}'
  + '#plain .plain-title{display:block}#plain .plain-piece .k{margin:0 0 .5em;font-size:12px}'
  + '#plain .plain-preview{font:15px/1.42 var(--serif);max-height:clamp(158px,32vh,325px);overflow:auto;scrollbar-width:thin;padding-right:.4em;margin-bottom:.65em}'
  + '#plain .plain-preview p{margin:0 0 .55em}#plain .plain-preview :is(h2,h3,h4){margin:.4em 0;font:600 16px/1.3 var(--sans)}'
  + '#plain .plain-preview .thumbnail{float:right;width:min(36%,220px);max-height:156px;object-fit:contain;margin:.2em 0 .5em .7em}'
  + '#plain .plain-read{position:absolute;top:0;right:0;display:grid;place-items:center;width:60px;height:var(--row);text-decoration:none;font:500 12px/1.2 var(--sans);color:var(--ink2)}'
  + '#plain .plain-read::before{content:"";position:absolute;inset:calc(50% - 12px) 0;border:1px solid var(--line2);border-color:color-mix(in srgb,var(--ink2) 28%,var(--line))}'
  + '#plain details[open]+.plain-read,#plain .plain-read:is(:hover,:focus-visible){color:var(--ink)}#plain .plain-read:hover::before{border-color:var(--ink2)}#plain .plain-read:focus-visible{outline:2px solid var(--teal);outline-offset:-2px}@media(pointer:coarse){#plain .plain-piece{--row:48px}}'
  + '#plain .plain-core>h2,#plain #entries>h2,#plain .plain-entries>summary{font:600 22px/1.3 var(--sans);padding:.35em 0;margin:0}'
  + '#plain summary h2{display:inline;font-size:inherit}#plain .plain-core>h2{color:var(--orange)}'
  + '#plain .plain-type{margin:0 0 1em}#plain .plain-type>summary{font-size:18px;border-bottom:1px solid var(--line2);margin-bottom:.3em}'
  + '#plain #entries{container-type:inline-size}#plain .plain-columns{display:flex;flex-direction:column}#plain .plain-columns>div{display:contents}'
  + '@container(min-width:740px){#plain .plain-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4%}#plain .plain-columns>div{display:block}}'
  + '#plain .k{font:13px/1.6 var(--mono);color:var(--ink2)}'
  + '#plain nav{display:flex;gap:1.25em;flex-wrap:wrap;margin:1.6em 0 1em;padding:1em 0;border-block:1px solid var(--line2);font:600 16px var(--sans);scroll-margin-top:70px}'
  + '#plain nav a{color:var(--ink2);text-decoration:none;scroll-margin-top:90px}#plain nav a:hover{color:var(--teal);text-decoration:underline}'
  + '</style>\n';

// ser: what model.serialize returns ({ text: {path: json text}, md: {id: body} }); render: the reader's BlawgMD.render;
// indexHtml: the current blawg/index.html, or null to leave that file alone. Returns {path: html}.
export function staticFiles(ser, render, indexHtml) {
  const J = (name, d) => { try { return JSON.parse(ser.text['blawg/data/' + name + '.json'] || 'null') || d; } catch (e) { return d; } };
  const groups = J('groups', []), pieces = J('pieces', []), site = J('site', {});
  const live = corePieces({ groups, pieces });
  const LIVE = Object.create(null); live.forEach((p) => { LIVE[p.id] = p; });
  const md = (text, pre) => render(text || '', { piece: (id) => (LIVE[id] ? pre + id + '.html' : null) });
  const readingBody = (text) => md(text, '').replace(/(<img[^>]* src=")(?!https?:|\/|\.\.\/)/g, '$1../');
  const out = {};

  live.forEach((p, i) => {
    const prev = live[i - 1], next = live[i + 1];
    const body = p.locked ? '' : readingBody(ser.md[p.id]);
    const description = readingBody(p.desc);
    const summary = description.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    out[READ + p.id + '.html'] = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(p.title) + ' · Blawg</title>\n'
      + (summary ? '<meta name="description" content="' + summary + '">\n' : '') + '<style>' + CSS + '</style>\n</head>\n<body>\n'
      + '<p class="k"><a href="../">← Blawg</a> · <a href="../#collections">Core Collections</a></p>\n<h1>' + esc(p.title) + '</h1>\n' + (description ? '<div class="d">' + description + '</div>\n' : '')
      + body + '\n<div class="pn">' + (next ? '<a href="' + next.id + '.html">Next: ' + esc(next.title) + ' →</a>' : '') + (prev ? '<a href="' + prev.id + '.html">← Previous: ' + esc(prev.title) + '</a>' : '')
      + '<a href="../#collections">All pieces</a><a href="../#p=' + p.id + '">Open this in the full blog</a></div>\n</body>\n</html>\n';
  });

  const source = ser.text['blawg/data/investigations.json'];
  let investigations = null;
  if (source != null) {
    const page = publicInvestigations({ investigations: JSON.parse(source), groups, pieces });
    if (LIVE.investigations) throw new Error('The investigations path is reserved.');
    investigations = page;
    out[READ + 'investigations.html'] = investigationsPage(page, readingBody, LIVE);
  }

  if (indexHtml != null) {
    const a = indexHtml.indexOf(START), b = indexHtml.indexOf(END);
    if (a >= 0 && b > a) {
      let h = '<div id="plain" class="wide"><div class="body">\n' + HOME_STYLE;
      if (site.intro) h += '<div class="plain-hi" role="region" aria-label="Introduction" tabindex="0">' + md(site.intro, 'read/') + '</div>\n';
      if (live.length && investigations) h += '<nav aria-label="Browse Blawg"><a href="#collections">Core Collections</a><a href="#entries">Entries</a></nav>\n<div class="plain-directory">\n';
      if (live.length) {
        h += '<section id="collections" class="plain-core"><h2>Core Collections</h2>\n'
          + md(site.browseIntro, 'read/') + '\n'
          + '<ol>' + live.map((p) => plainPiece(p, ser.md[p.id], md)).join('\n') + '</ol>\n</section>\n';
      }
      if (investigations && !investigations.entries.length && !investigations.intro.trim()) {
        h += '<section id="entries"><h2 id="investigations">Entries</h2></section>\n';
      } else if (investigations) {
        h += '<section id="entries"><details class="plain-entries" open><summary id="investigations"><h2>Entries</h2></summary>\n'
          + investigationEntries(investigations, (text) => md(text, 'read/'), LIVE, true)
          + '<p class="k"><a href="read/investigations.html">Open the Entries page</a></p>\n</details></section>\n';
      }
      if (live.length && investigations) h += '</div>\n';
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
