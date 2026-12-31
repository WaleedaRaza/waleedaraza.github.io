import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { staticFiles, staticChanges } from '../../blawg/editor/static.js';
import { sections } from '../../blawg/editor/investigation-model.js';

const win = {};
vm.runInNewContext(fs.readFileSync(new URL('../../blawg/app/md.js', import.meta.url), 'utf8'), { window: win });
const path = 'blawg/read/investigations.html';
const entryPath = id => 'blawg/read/entry.' + id + '.html';
const entry = (id, fields = {}) => ({
  id, state: 'live', section: sections[0], order: 1, title: id, body: 'Sample',
  planned: [], links: [], video: '', demo: '', ...fields,
});
function build(page, intro = '', browseIntro) {
  const text = {
    'blawg/data/site.json': JSON.stringify({ intro, browseIntro }),
    'blawg/data/groups.json': JSON.stringify([{ id: 'ok', name: 'Okay', order: 1 }, { id: 'off', hidden: true }]),
    'blawg/data/pieces.json': JSON.stringify([
      { id: 'ready', title: 'Ready', state: 'live', group: 'ok' },
      { id: 'seed', title: 'Seed', state: 'seed', group: 'ok' },
      { id: 'hidden', title: 'Hidden', state: 'live', group: 'off' },
    ]),
    'blawg/data/investigations.json': JSON.stringify(page),
  };
  return staticFiles({ text, md: {} }, win.BlawgMD.render, 'A<!--plain:start-->old<!--plain:end-->Z');
}

test('plain home keeps Hi bounded, Core always visible, Entries foldable and both generations of links intact', () => {
  const intro = '# Hi.\n\n> A quote.\n>\n> An attribution.\n\n[Opening](piece:ready).\n\nMore **writing**.\n\n## Final note\n\nThe end.';
  const page = { intro: 'The investigations intro.', entries: [
    entry('collections', { title: 'Example', body: '![Picture](img/test.jpg) [Inline](piece:ready)',
      links: [{ id: 'ready', label: 'Further reading', kind: 'related' }] }),
    entry('secret', { state: 'draft', body: 'Private material' }),
  ] };
  const home = build(page, intro)['blawg/index.html'];
  assert.match(home, /<h2>Hi\.<\/h2>\s*<blockquote><p>A quote\.<\/p>\s*<p>An attribution\.<\/p><\/blockquote>/);
  assert.match(home, /\.plain-hi\{[^}]*max-height:[^}]*overflow-y:auto/);
  assert.match(home, /<div class="plain-hi"[^>]*tabindex="0"><h2>Hi\./);
  assert.match(home, /href="read\/ready.html">Opening<\/a>\.<\/p>\s*<p>More <strong>writing<\/strong>\.<\/p>/);
  assert.match(home, /<p>The end\.<\/p>\s*<\/div>\s*<nav/);
  assert.match(home, /<a href="#collections">Core Collections<\/a><a href="#entries">Entries<\/a><\/nav>/);
  assert.doesNotMatch(home, /#plain:not\(:has|#investigations\{display:none|Core Collections brings together/);
  assert.match(home, /<details id="investigations&amp;entry=collections"><summary><span id="entries&amp;entry=collections">Example<\/span><\/summary>/);
  assert.match(home, /src="img\/test.jpg".*href="read\/ready.html">Inline/);
  assert.match(home, /href="read\/ready.html">Further reading/);
  assert.match(home, /<div class="plain-directory">\s*<section id="collections" class="plain-core"><h2>Core Collections<\/h2>\s*<ol><li class="plain-piece"><span class="plain-title">Ready<\/span><a class="plain-read" href="read\/ready.html" aria-label="Read Ready">Read →<\/a><\/li><\/ol>/);
  assert.match(home, /<\/ol>\s*<\/section>\s*<section id="entries"><details class="plain-entries" open><summary id="investigations"><h2>Entries<\/h2><\/summary>\s*<p>The investigations intro\.<\/p>/);
  assert.doesNotMatch(home, /Private material|secret|hidden\.html|<script>|>Investigations<|Read the rest/);
  const ids = [...home.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('the Core paragraph supports Markdown, visible piece links and an intentionally blank value', () => {
  const page = { intro: 'Entries intro.', entries: [entry('one')] };
  const home = build(page, '', '**Here** [one](piece:ready) [two](piece:hidden) <script>')['blawg/index.html'];
  assert.match(home, /Core Collections<\/h2>\s*<p><strong>Here<\/strong> <a class="plink" href="read\/ready.html">one<\/a> two &lt;script&gt;<\/p>\s*<ol>/);
  assert.doesNotMatch(home, /<div class="plain-hi"|hidden\.html|<script>/);
  assert.match(build(page, '', '')['blawg/index.html'], /Core Collections<\/h2>\s*<ol>/);
});

test('plain article and entry pages use fluid gutters with no fixed reading width', () => {
  const files = build({ intro: '', entries: [entry('one')] });
  for (const html of [files['blawg/read/ready.html'], files[path], files[entryPath('one')]]) {
    const body = html.match(/body\{([^}]*)\}/)[1];
    assert.match(body, /padding-left:max\(16px,4vw,env\(safe-area-inset-left/);
    assert.match(body, /padding-right:max\(16px,4vw,env\(safe-area-inset-right/);
    assert.doesNotMatch(body, /max-width/);
  }
  const home = files['blawg/index.html'];
  assert.match(home, /@media\(min-width:820px\)\{#plain \.plain-directory\{display:grid/);
  assert.match(home, /\.plain-core>ol\{[^}]*max-height:[^}]*overflow:auto/);
  assert.match(home, /\.plain-preview\{font:15px[^}]*max-height:[^}]*overflow:auto/);
});

test('seven sections form one ordered index, folded at home and expanded on the standalone fallback', () => {
  const entries = sections.map((section, i) => entry('sample-' + i, { section })).reverse();
  const files = build({ intro: '', entries });
  const order = html => [...html.matchAll(/<details class="plain-type"( open)? style="order:(\d+)"><summary><h2>([^<]+)<\/h2>/g)]
    .map(m => [!!m[1], +m[2], m[3].replaceAll('&amp;', '&')]);
  const home = files['blawg/index.html'];
  assert.match(home, /class="plain-columns">\s*<details class="plain-type"/);
  assert.deepEqual(order(home), sections.map((name, i) => [false, i, name]));
  assert.deepEqual(order(files[path]), sections.map((name, i) => [true, i, name]));
  assert.match(files[path], /<title>Entries · Blawg<\/title>/);
  assert.match(files[path], /<h1>Entries<\/h1>/);
  assert.match(files[path], /href="\.\.\/#entries"/);
  assert.match(home, /href="read\/entry\.sample-0\.html"/);
  assert.doesNotMatch(home, /href="read\/investigations\.html#/);
  assert.match(files[entryPath('sample-0')], /href="entry\.sample-1\.html"/);
  assert.match(files[entryPath('sample-1')], /href="entry\.sample-0\.html"/);
  assert.match(files[entryPath('sample-1')], /href="entry\.sample-2\.html"/);
});

test('public questions are deliberate, inert titles in both plain views', () => {
  const files = build({ intro: '', entries: [
    entry('question', { question: true, title: 'Why <this> & that?', body: '', planned: ['video', 'short'] }),
    entry('held', { state: 'draft', question: true, title: 'Private question?', body: '' }),
  ] });
  for (const html of [files[path], files['blawg/index.html']]) {
    assert.match(html, /<p class="plain-question" id="[^"]+">(?:<span [^>]+>)?Why &lt;this&gt; &amp; that\?(?:<\/span>)?<\/p>/);
    assert.doesNotMatch(html, /<details id=|Link to entry|Planned |Watch the|Email Waleed|mailto:|Wuddha|Private question/);
  }
  assert.ok(!Object.keys(files).some(file => file.startsWith('blawg/read/entry.')));
  const withBody = build({ intro: '', entries: [entry('written', { planned: ['short'] })] });
  assert.doesNotMatch(JSON.stringify(withBody), /Planned|Short video|Watch the|Wuddha/);
});

test('Core Collections and piece navigation share a single visible, numeric order across legacy groups', () => {
  const item = (id, fields = {}) => ({ id, title: id, state: 'live', ...fields });
  const text = {
    'blawg/data/groups.json': JSON.stringify([
      { id: 'a', name: 'Legacy A', order: 1 }, { id: 'b', name: 'Legacy B', order: 2 },
      { id: 'private', name: 'Legacy C', hidden: true },
    ]),
    'blawg/data/sections.json': JSON.stringify({ intros: { a: 'Old category intro', private: 'Private note' } }),
    'blawg/data/pieces.json': JSON.stringify([
      item('last-but-one', { group: 'a' }), item('first', { group: 'b', coreOrder: 2 }),
      item('last', { group: null }), item('second', { coreOrder: 10 }),
      item('third', { group: 'a', coreOrder: 10 }), item('secret', { group: 'private', coreOrder: 1 }),
      item('unknown', { group: 'missing' }), item('draft', { state: 'draft' }),
    ]),
    'blawg/data/investigations.json': JSON.stringify({ intro: '[Read](piece:second)', entries: [
      entry('example', { links: [{ id: 'last', kind: 'essay', label: 'Read this' }, { id: 'secret', kind: 'related', label: 'Private note' }] }),
    ] }),
  };
  const files = staticFiles({ text, md: {} }, win.BlawgMD.render, '<!--plain:start--><!--plain:end-->');
  const home = files['blawg/index.html'], core = home.split('class="plain-core"')[1].split('</section>')[0];
  assert.equal((core.match(/<ol>/g) || []).length, 1);
  assert.deepEqual([...core.matchAll(/href="read\/([a-z-]+)\.html"/g)].map(m => m[1]),
    ['first', 'second', 'third', 'last-but-one', 'last']);
  assert.match(files['blawg/read/second.html'], /href="third.html">Next: third/);
  assert.match(files['blawg/read/second.html'], /href="first.html">← Previous: first/);
  assert.match(files['blawg/read/second.html'], /href="\.\.\/#collections">Core Collections/);
  assert.match(files[path], /href="last.html">Read this/);
  assert.match(home, /href="read\/second.html">Read/);
  assert.doesNotMatch(JSON.stringify(files), /Legacy |Old category intro|Private note|secret|unknown\.html|draft\.html/);
});

test('plain previews respect authored Markdown, type, tags, pictures, visible links and the two-block fallback', () => {
  const text = {
    'blawg/data/pieces.json': JSON.stringify([
      { id: 'manual', title: 'A <title>', state: 'live', body: true, type: 'Essay', tags: ['Tools', 'A & B'],
        img: 'blawg/img/sample.jpg', desc: '**Custom** [Read](piece:auto) [Draft](piece:seed)\n\nAnother paragraph.' },
      { id: 'auto', title: 'Second', state: 'live', body: true, desc: 'Full article introduction.', corePreview: '' },
      { id: 'locked', title: 'Unavailable', state: 'live', body: true, locked: true },
      { id: 'seed', title: 'Private title', state: 'seed', desc: 'Private description' },
    ]),
  };
  const md = {
    manual: 'Full text only.',
    auto: '# Section\n\nAn ==opening==.\n\nNext paragraph.\n\nThird paragraph.',
    locked: 'Ciphertext',
  };
  const files = staticFiles({ text, md }, win.BlawgMD.render, '<!--plain:start--><!--plain:end-->');
  const home = files['blawg/index.html'];
  assert.match(home, /<summary>A &lt;title&gt;<\/summary><p class="k">Essay · Tools · A &amp; B<\/p>/);
  assert.match(home, /class="thumbnail" loading="lazy" src="img\/sample.jpg"/);
  assert.match(home, /<strong>Custom<\/strong> <a class="plink" href="read\/auto.html">Read<\/a> Draft/);
  assert.match(home, /<p>Another paragraph\.<\/p><\/div><\/details><a class="plain-read" href="read\/manual.html" aria-label="Read A &lt;title&gt;">Read →<\/a>/);
  assert.match(home, /An <mark>opening<\/mark>\.<\/p>\s*<p>Next paragraph\.<\/p>/);
  assert.doesNotMatch(home, /Third paragraph|Full text only|<h2>Section|Full article introduction/);
  assert.match(files['blawg/read/auto.html'], /Full article introduction/);
  const custom=JSON.parse(text['blawg/data/pieces.json']);
  custom[1].corePreview='Only the preview.';
  const edited=staticFiles({text:{'blawg/data/pieces.json':JSON.stringify(custom)},md},win.BlawgMD.render,'<!--plain:start--><!--plain:end-->');
  assert.match(edited['blawg/index.html'], /Only the preview/);
  assert.doesNotMatch(edited['blawg/read/auto.html'], /Only the preview/);
  assert.match(files['blawg/read/manual.html'], /<div class="d"><p><strong>Custom<\/strong> <a class="plink" href="auto.html">/);
  assert.match(files['blawg/read/manual.html'], /Full text only/);
  assert.doesNotMatch(JSON.stringify(files), /Ciphertext|Private (title|description)|seed\.html/);
});

test('plain investigations share the native Markdown renderer, ordering and visibility rules', () => {
  const result = build({ intro: '**Intro** ![image](img/test.jpg)', entries: [
    entry('third', { section: sections[6], title: '<script>' }),
    entry('second', { order: 2, planned: ['video', 'essay'], links: [
      { id: 'ready', label: 'Read & share', kind: 'essay' },
      { id: 'seed', label: 'Only in draft', kind: 'related' },
    ] }),
    entry('first', { body: '[Open](piece:ready) [Wait](piece:hidden) ==test==' }),
    entry('empty', { body: '', links: [{ id: 'hidden', label: 'Unpublished', kind: 'essay' }] }),
    entry('secret', { state: 'draft', video: 'https://youtu.be/abcd1234567' }),
  ] });
  const html = result[path];
  assert.match(result['blawg/index.html'], /href="read\/investigations.html"/);
  assert.deepEqual([...html.matchAll(/<details id="([^"]+)" open>/g)].map(m => m[1]), ['first', 'second', 'third']);
  assert.deepEqual([...result['blawg/index.html'].matchAll(/<\/details><a class="plain-read" href="read\/entry\.([^.]+)\.html" aria-label="Read [^"]+">Read →<\/a>/g)].map(m => m[1]), ['first', 'second', 'third']);
  assert.deepEqual(Object.keys(result).filter(file => file.startsWith('blawg/read/entry.')).sort(),
    ['first', 'second', 'third'].map(entryPath));
  assert.match(result[entryPath('first')], /href="ready\.html">Open<\/a> Wait <mark>test<\/mark>/);
  assert.match(result[entryPath('second')], /href="ready\.html">Read &amp; share<\/a>/);
  assert.match(result[entryPath('third')], /<h1>&lt;script&gt;<\/h1>/);
  assert.doesNotMatch(JSON.stringify(result), /Only in draft|Unpublished|hidden\.html|abcd1234567/);
  assert.doesNotMatch(JSON.stringify(result), /mailto:|Email Waleed|Link to entry/);
  assert.match(html, /<strong>Intro<\/strong> <img alt="image" src="\.\.\/img\/test.jpg"/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /href="ready.html">Open<\/a> Wait <mark>test<\/mark>/);
  assert.match(html, /href="ready.html">Read &amp; share<\/a>/);
  assert.match(html, /href="\.\.\/#investigations&amp;entry=second"/);
  assert.doesNotMatch(html, /<script>|Only in draft|secret|Unpublished|hidden\.html|Wuddha|youtu|Planned/);
});

test('an entry excerpt replaces only the home preview and uses the native Markdown renderer', () => {
  const files = build({ intro: '', entries: [
    entry('custom', {
      excerpt: '**Only the preview** [Ready](piece:ready) [Wait](piece:hidden)\n\n![Preview](img/sample.jpg)',
      body: 'Complete ==article== [Ready](piece:ready).',
    }),
    entry('ordinary', { body: 'A self-contained entry.' }),
    entry('draft', { state: 'draft', excerpt: 'Private preview' }),
  ] });
  const home = files['blawg/index.html'];
  assert.match(home, /<strong>Only the preview<\/strong> <a class="plink" href="read\/ready.html">Ready<\/a> Wait/);
  assert.match(home, /alt="Preview" src="img\/sample.jpg"/);
  assert.match(home, /href="read\/entry\.custom\.html"/);
  assert.doesNotMatch(home, /Complete|hidden\.html|Private preview/);
  for (const html of [files[path], files[entryPath('custom')]]) {
    assert.match(html, /Complete <mark>article<\/mark> <a class="plink" href="ready.html">Ready/);
    assert.doesNotMatch(html, /Only the preview|sample\.jpg|Private preview/);
  }
  for (const html of [home, files[path]]) assert.match(html, /A self-contained entry\./);
});

test('each full Entry is a readable document and its neighbours skip previews, titles and drafts', () => {
  const files = build({ intro: '', entries: [
    entry('first', { body: 'First article only.' }),
    entry('question', { order: 2, question: true, body: '' }),
    entry('teaser', { order: 3, previewOnly: true, body: '', excerpt: 'Teaser only.' }),
    entry('private', { order: 4, state: 'draft', title: 'Private title', body: 'Draft manuscript.' }),
    entry('last', { order: 5, title: 'A & B', body: 'Last article only.\n\n![Public image](img/test.jpg)' }),
  ] });
  const first = files[entryPath('first')], last = files[entryPath('last')];
  assert.match(first, /<!doctype html>/i);
  assert.match(first, /<h1>first<\/h1>/);
  assert.match(first, /<p>First article only\.<\/p>/);
  assert.match(first, /href="entry\.last\.html"/);
  assert.match(last, /<h1>A &amp; B<\/h1>/);
  assert.match(last, /href="entry\.first\.html"/);
  assert.match(last, /src="\.\.\/img\/test\.jpg"/);
  assert.doesNotMatch(first, /Last article only|Teaser only|<dialog/);
  assert.doesNotMatch(last, /First article only|Teaser only|<dialog/);
  assert.doesNotMatch(JSON.stringify(files), /Draft manuscript|Private title|entry\.(?:teaser|question|private)\.html/);
  for (const id of ['question', 'teaser', 'private']) assert.ok(!(entryPath(id) in files));
  for (const html of [files[path], files['blawg/index.html']]) assert.match(html, /Teaser only/);
});

test('an Entry losing full visibility removes the old file, body and public links on the next save', async () => {
  const generate = fields => build({ intro: '', entries: [
    entry('retained', { title: 'Still readable', body: 'Keep this.' }),
    ...(fields ? [entry('changed', { order: 2, ...fields })] : []),
  ] });
  const before = generate({ body: 'Previously readable manuscript.' });
  assert.match(before[entryPath('retained')], /href="entry\.changed\.html"/);
  for (const fields of [
    { state: 'draft', body: 'Previously readable manuscript.' },
    { question: true, body: '' },
    { previewOnly: true, body: '', excerpt: 'Approved summary.' },
    null,
  ]) {
    const after = generate(fields);
    const changes = await staticChanges(after, Object.fromEntries(Object.keys(before).map(file => [file, 'old'])));
    assert.deepEqual(changes.deletes, [entryPath('changed')]);
    assert.doesNotMatch(JSON.stringify(after), /Previously readable manuscript|entry\.changed\.html/);
    assert.match(after[entryPath('retained')], /Keep this\./);
    if (fields?.previewOnly) assert.match(after['blawg/index.html'], /Approved summary\./);
  }
});

test('only attached, public media enables a watch or demonstration link', () => {
  const files = build({ intro: '', entries: [entry('film', {
    body: '', planned: ['video', 'demo'], video: 'https://www.youtube.com/watch?v=abcd1234567&t=2',
    demo: 'https://example.org/try',
  })] });
  assert.match(files[path], /href="https:\/\/www.youtube.com\/@Wuddha1881"/);
  for (const html of [files[path], files[entryPath('film')]]) {
    assert.match(html, /href="https:\/\/www.youtube.com\/watch\?v=abcd1234567&amp;t=2"/);
    assert.match(html, /href="https:\/\/example.org\/try"/);
    assert.doesNotMatch(html, /Planned/);
  }
});

test('malformed and private inputs block static generation', () => {
  const entries = [entry('one')];
  assert.throws(() => build({ intro: '', entries, inventory: [] }));
  for (const fields of [{ note: 'private' }, { question: true }, { previewOnly: true, excerpt: 'Preview' },
    { id: '../outside' }, { body: '' }, { video: 'https://example.org/fake' }, { demo: 'javascript:alert(0)' }]) {
    assert.throws(() => build({ intro: '', entries: [entry('two', fields)] }));
  }
});

test('unpublishing the last entry replaces both pages with a safe, empty Entries section', async () => {
  const files = build({ intro: '', entries: [entry('draft', { state: 'draft' })] });
  const index = 'blawg/index.html';
  assert.match(files[index], /<section id="entries"><h2 id="investigations">Entries<\/h2><\/section>/);
  assert.match(files[path], /<h1>Entries<\/h1>\s*<p class="pn">/);
  assert.doesNotMatch(files[index] + files[path], /draft|Sample|<details|mailto:|Open the Entries page/);
  const changes = await staticChanges(files, { [path]: 'old', [index]: 'old' });
  assert.deepEqual(changes.deletes, []);
  assert.equal(changes.writes[path], files[path]);
  assert.equal(changes.writes[index], files[index]);
  const published = build({ intro: '', entries: [entry('new', { title: 'A "new" <entry>' })] });
  assert.match(published[index], /href="read\/entry\.new\.html" aria-label="Read A &quot;new&quot; &lt;entry&gt;">Read →/);
  assert.match(published[path], /<details id="new" open><summary>A &quot;new&quot; &lt;entry&gt;<\/summary>\s*<p>Sample<\/p>/);
});
