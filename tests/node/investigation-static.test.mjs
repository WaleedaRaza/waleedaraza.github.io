import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { staticFiles, staticChanges } from '../../blawg/editor/static.js';
import { sections } from '../../blawg/editor/investigation-model.js';

const win = {};
vm.runInNewContext(fs.readFileSync(new URL('../../blawg/app/md.js', import.meta.url), 'utf8'), { window: win });
const path = 'blawg/read/investigations.html';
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

test('plain home keeps Hi bounded, Core then Entries open and both generations of links intact', () => {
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
  assert.match(home, /<section id="collections"><details class="plain-core" open><summary><h2>Core Collections<\/h2><\/summary>\s*<ol><li><a href="read\/ready.html">Ready<\/a><\/li><\/ol>/);
  assert.match(home, /<\/ol>\s*<\/details><\/section>\s*<section id="entries"><details class="plain-entries" open><summary id="investigations"><h2>Entries<\/h2><\/summary>\s*<p>The investigations intro\.<\/p>/);
  assert.doesNotMatch(home, /Private material|secret|hidden\.html|<script>|>Investigations<|Read the rest/);
  const ids = [...home.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('the Core paragraph supports Markdown, visible piece links and an intentionally blank value', () => {
  const page = { intro: 'Entries intro.', entries: [entry('one')] };
  const home = build(page, '', '**Here** [one](piece:ready) [two](piece:hidden) <script>')['blawg/index.html'];
  assert.match(home, /Core Collections<\/h2><\/summary>\s*<p><strong>Here<\/strong> <a class="plink" href="read\/ready.html">one<\/a> two &lt;script&gt;<\/p>\s*<ol>/);
  assert.doesNotMatch(home, /<div class="plain-hi"|hidden\.html|<script>/);
  assert.match(build(page, '', '')['blawg/index.html'], /Core Collections<\/h2><\/summary>\s*<ol>/);
});

test('open categories flow in two independent stacks, with one canonical order on phones and standalone', () => {
  const entries = sections.map((section, i) => entry('sample-' + i, { section })).reverse();
  const files = build({ intro: '', entries });
  const order = html => [...html.matchAll(/<details class="plain-type" open style="order:(\d+)"><summary><h2>([^<]+)<\/h2>/g)]
    .map(m => [+m[1], m[2].replaceAll('&amp;', '&')]);
  const home = files['blawg/index.html'];
  assert.match(home, /class="plain-columns"><div>/);
  assert.deepEqual(order(home).map(([i]) => i), [0, 2, 4, 6, 1, 3, 5]);
  assert.deepEqual(order(home).sort(([a], [b]) => a - b), order(files[path]));
  assert.deepEqual(order(files[path]).map(([, name]) => name), sections);
  assert.match(files[path], /<title>Entries · Blawg<\/title>/);
  assert.match(files[path], /<h1>Entries<\/h1>/);
  assert.match(files[path], /href="\.\.\/#entries"/);
  assert.match(files['blawg/index.html'], /href="read\/investigations.html#sample-0"/);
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
  assert.match(home, /<p>Another paragraph\.<\/p><\/div><\/details><a href="read\/manual.html" aria-label="Read the full piece/);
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
  assert.deepEqual([...html.matchAll(/<details id="(.+?)">/g)].map(m => m[1]), ['first', 'second', 'third']);
  assert.match(html, /<strong>Intro<\/strong> <img alt="image" src="\.\.\/img\/test.jpg"/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /href="ready.html">Open<\/a> Wait <mark>test<\/mark>/);
  assert.match(html, /href="ready.html">Read &amp; share<\/a>/);
  assert.match(html, /href="\.\.\/#investigations&amp;entry=second"/);
  assert.doesNotMatch(html, /<script>|Only in draft|secret|Unpublished|hidden\.html|Wuddha|youtu|Planned/);
});

test('only attached, public media enables a watch or demonstration link', () => {
  const html = build({ intro: '', entries: [entry('film', {
    planned: ['video', 'demo'], video: 'https://www.youtube.com/watch?v=abcd1234567&t=2',
    demo: 'https://example.org/try',
  })] })[path];
  assert.match(html, /href="https:\/\/www.youtube.com\/@Wuddha1881"/);
  assert.match(html, /href="https:\/\/www.youtube.com\/watch\?v=abcd1234567&amp;t=2"/);
  assert.match(html, /href="https:\/\/example.org\/try"/);
  assert.doesNotMatch(html, /Planned/);
});

test('malformed and private inputs block static generation', () => {
  const entries = [entry('one')];
  assert.throws(() => build({ intro: '', entries, inventory: [] }));
  for (const fields of [{ note: 'private' }, { question: true }, { body: '' }, { video: 'https://example.org/fake' }, { demo: 'javascript:alert(0)' }]) {
    assert.throws(() => build({ intro: '', entries: [entry('two', fields)] }));
  }
});

test('unpublishing the last entry removes the page and its index link', async () => {
  const files = build({ intro: '', entries: [entry('draft', { state: 'draft' })] });
  assert.equal(files[path], undefined);
  assert.doesNotMatch(files['blawg/index.html'], /investigations\.html/);
  assert.deepEqual((await staticChanges(files, { [path]: 'old' })).deletes, [path]);
});
