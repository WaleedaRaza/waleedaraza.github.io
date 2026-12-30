import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// load.js and md.js are browser scripts. Run them in a bare context and take what they put on window.
function loadReader() {
  const win = {};
  const ctx = { window: win, document: { getElementById: () => null }, fetch: () => Promise.reject(new Error('offline')), console: { error() {} } };
  for (const f of ['load.js', 'md.js', 'directory.js']) vm.runInNewContext(fs.readFileSync(new URL('../../blawg/app/' + f, import.meta.url), 'utf8'), ctx);
  return win;
}
const plain = (x) => JSON.parse(JSON.stringify(x));   // objects from the vm context have another realm's prototypes
const groups = (n, hidden = []) => Array.from({ length: n }, (_, i) => ({ id: 'g' + (i + 1), name: 'Group ' + (i + 1), order: i + 1, accent: i % 2 ? 'teal' : 'orange', art: null, ...(hidden.includes(i + 1) ? { hidden: true } : {}) }));
const piece = (id, group, state) => ({ id, title: id, desc: '', group, type: null, state, art: [], img: null, locked: false, body: false });

test('show every assigned format and use Entry only as the fallback', () => {
  const {BlawgFormats: f} = loadReader();
  const title = {section:'Case Studies',question:true,planned:['essay','video'],body:'',links:[]};
  assert.deepEqual(plain(f.of(title)),['essay','video']);
  assert.deepEqual(plain(f.of({...title,planned:['video','short','demo']})),['video','demo','short']);
  assert.deepEqual(plain(f.of({...title,planned:['post','demo']})),['post','demo']);
  assert.equal(f.label('post'),'Post');
  assert.equal(f.labelFor(title),'Essay + Video essay');
  assert.equal(f.labelFor({...title,planned:['video']}),'Video essay');
  assert.equal(f.type({type:'Video essay'}),'video');
  assert.equal(f.type({type:'Demonstration'}),'demo');
  assert.equal(f.type({...title,planned:[]}), 'entry');
  assert.equal(f.type({...title,question:false,textFormat:'post',body:'Full text',video:'https://youtu.be/12345678901'}),'post');
  assert.equal(f.type({type:'Essay'}),'essay');
  assert.equal(f.type({type:'Collection'}),'post');
  assert.equal(f.type({type:'Note'}),'entry');
});

test('filters video independently of subject tags and keeps concealed text out of search', () => {
  const {BlawgFormats: f} = loadReader();
  const row={title:'Café tables',state:'live',section:'Case Studies',planned:['essay','video'],tags:['Sports','Games','Poker'],
    body:'Secret paragraph',excerpt:'Visible phrase',video:'https://youtu.be/12345678901'};
  const search=(row,terms=[],formats=[],tags=[])=>f.matches(row,{},terms,formats,tags);
  assert.equal(f.fold('    #Café    #Poker '),'cafe poker');
  assert.deepEqual(plain(f.topics(row)),['Sports','Games','Poker']);
  assert.deepEqual(plain(f.topics({...row,planned:[]})),row.tags);
  assert.deepEqual(plain(f.topics({...row,tags:['Video essay','Music','Video essays']})),['Music']);
  assert.equal(search({...row,state:'draft'}),false);
  assert.equal(search({...row,question:true},['visible']),false);
  assert.equal(search({...row,previewOnly:true},['visible','secret']),false);
  assert.equal(search({...row,previewOnly:true},['visible','cafe'],['post','essay'],['music','poker']),true);
  assert.equal(search({...row,question:true},['cafe','poker'],['essay'],['video essay']),false);
  assert.equal(search({...row,question:true},['cafe','poker'],['video'],['poker']),true);
  assert.equal(search({...row,question:true,planned:[]},[],['video']),false);
  assert.equal(search({...row,question:true,planned:['video']},[],['entry']),false);
  assert.equal(search({...row,previewOnly:true,planned:[]},[],['video']),false);
  assert.equal(search({...row,planned:[]},[],['video']),true);
  assert.equal(search({...row,tags:['Video essays'],planned:[],video:''},[],['video']),false);
  assert.equal(search(row,['paragraph'],['entry'],['poker']),false);
  assert.equal(search(row,['paragraph'],['essay'],['poker']),true);
});

test('the map includes ungrouped live pieces but never hidden or unknown groups', () => {
  const { BlawgLayout } = loadReader();
  const ungrouped = { ...piece('f', null, 'live'), tags: ['Design'], coreOrder: 1 };
  const D = BlawgLayout(groups(3, [2]), [piece('a', 'g1', 'live'), piece('b', 'g1', 'seed'), piece('c', 'g1', 'draft'), piece('d', 'g2', 'live'), piece('e', 'g3', 'live'), ungrouped, piece('missing', 'gone', 'live')], [], null, 'left');
  assert.deepEqual(plain(D.groups.map((g) => [g.id, g.order, g.n])), [['g1', 1, 1], ['g3', 2, 1], ['@core', 3, 1]]);
  assert.deepEqual(plain(D.pieces.map((p) => p.id)), ['a', 'e', 'f']);
  assert.equal(ungrouped.group, null);
  assert.deepEqual(plain(D.pieces[2].tags), ['Design']);
  assert.equal(D.pieces[2].coreOrder, 1);
  assert.equal(BlawgLayout([], [piece('lone', null, 'live')], [], null, 'left').pieces.length, 1);
});

test('a connection is drawn only when it is live and both ends are shown', () => {
  const { BlawgLayout } = loadReader();
  const conns = [
    { id: 'lk-1', ends: ['a', 'b'], text: '', label: '', state: 'live' },
    { id: 'lk-2', ends: ['a', 'e'], text: '', label: '', state: 'live' },
    { id: 'lk-3', ends: ['a', 'e'], text: '', label: '', state: 'draft' },
  ];
  const D = BlawgLayout(groups(3), [piece('a', 'g1', 'live'), piece('b', 'g1', 'draft'), piece('e', 'g3', 'live')], conns, null, 'left');
  assert.deepEqual(plain(D.bridges.map((b) => b.id)), ['lk-2']);
});

for (const mode of ['left', 'top', 'right', 'bottom', 'L', 'circle']) {
  for (const n of [0, 1, 2, 3, 11, 12]) {
    test(`layout stays finite with ${n} categories in mode ${mode}`, () => {
      const { BlawgLayout } = loadReader();
      for (const pieces of [[], n ? [piece('only', 'g1', 'live')] : []]) {
        const D = BlawgLayout(groups(n), pieces, [], null, mode);
        assert.equal(D.groups.length, n);
        assert.equal(D.pieces.length, pieces.length);
        assert.ok(Number.isFinite(D.uni.rho) && D.uni.rho < 1e6, 'board size ' + D.uni.rho);
        for (const p of D.pieces) assert.ok(Number.isFinite(p.q) && Number.isFinite(p.r));
      }
    });
  }
}

test('piece: links go through opts.piece; an unresolved link is plain words', () => {
  const { BlawgMD } = loadReader();
  const html = BlawgMD.render('See [this idea](piece:other-one) and [that](piece:hidden-one).', { piece: (id) => (id === 'other-one' ? '#p=other-one' : null) });
  assert.equal(html, '<p>See <a class="plink" href="#p=other-one">this idea</a> and that.</p>');
  assert.equal(BlawgMD.render('[x](piece:a)'), '<p>x</p>');
  assert.equal(BlawgMD.render('> [x](piece:a)', { piece: () => '#p=a' }), '<blockquote><p><a class="plink" href="#p=a">x</a></p></blockquote>');
});

test('a web link opens in a new tab and is marked as one', () => {
  const { BlawgMD } = loadReader();
  assert.equal(BlawgMD.render('[x](https://example.com)'), '<p><a class="xl" target="_blank" rel="noopener" href="https://example.com">x</a></p>');
});

test('==words== is a highlight, and only when it wraps words', () => {
  const { BlawgMD } = loadReader();
  assert.equal(BlawgMD.render('a ==b c== d'), '<p>a <mark>b c</mark> d</p>');
  assert.equal(BlawgMD.render('x==1 and y==2'), '<p>x==1 and y==2</p>');
  assert.equal(BlawgMD.render('==<b>=='), '<p><mark>&lt;b&gt;</mark></p>');
});

test('a link to a piece that is not shown still prints as a link; an unknown id prints plain words', () => {
  const { BlawgMD } = loadReader();
  const o = { piece: (id) => (id === 'live' ? '#p=live' : null), ghost: (id) => id === 'seed' };
  assert.equal(BlawgMD.render('[a](piece:live) [b](piece:seed) [c](piece:nope)', o), '<p><a class="plink" href="#p=live">a</a> <a class="plink off" href="#" role="button" data-pk="seed">b</a> c</p>');
  assert.equal(BlawgMD.render('[c](piece:nope)', { ...o, flag: true }), '<p><span class="pbad" title="no piece has the id nope">c</span></p>');
  assert.equal(BlawgMD.render('[c](piece:seed)'), '<p>c</p>');
});

// tables: the same lines render as a table in the reader (app/md.js) and in the editor preview (editor/markdown.js)
{
  const { test } = await import('node:test'); const assert = (await import('node:assert')).default; const fs = await import('node:fs'); const vm = await import('node:vm');
  const { renderMarkdown } = await import('../../blawg/editor/markdown.js');
  const win = {}; vm.runInNewContext(fs.readFileSync(new URL('../../blawg/app/md.js', import.meta.url), 'utf8'), { window: win });
  const both = [['reader', (s) => win.BlawgMD.render(s, { piece: () => '#p=x' })], ['editor', renderMarkdown]];
  const T = 'Before.\n\n| Experiment | What I\'d like to try |\n|---|---|\n| Bridge | Give ==two== people a [record](piece:x) |\n| Short |\n| a \\| b | **c** | extra |\n\nAfter.';
  for (const [name, r] of both) test('tables: ' + name, () => {
    const h = r(T);
    assert.ok(h.includes('<div class="tblw"><table><thead><tr><th>Experiment</th><th>What I&#39;d like to try</th></tr></thead>') || h.includes("<th>What I'd like to try</th>"), h);
    assert.strictEqual((h.match(/<tr>/g) || []).length, 4); assert.strictEqual((h.match(/<td/g) || []).length, 6, 'short rows are padded, long rows cut');
    assert.ok(h.includes('<mark>two</mark>') && h.includes('class="plink"') && h.includes('<td>a | b</td>') && h.includes('<strong>c</strong>'));
    assert.ok(h.includes('<p>Before.</p>') && h.includes('<p>After.</p>') && !h.includes('|---'));
    assert.ok(r('| a | b |\n|:--|--:|\n| 1 | 2 |').includes('<th style="text-align:right">b</th>'));
    assert.ok(!r('| just | pipes |\n| no | rule row |').includes('<table'), 'without the |---| row it stays text');
    assert.ok(!r('a | b\n---\nc').includes('<table'), 'a plain rule is not a table');
    assert.ok(!r('| <script>x</script> | b |\n|---|---|\n| 1 | 2 |').includes('<script'));
  });
}

// old browsers: the reader's scripts must parse as ES5 (no arrow functions, template strings, let/const, newer regex syntax),
// because one unreadable file used to take the whole page down. admin.js is the exception: it is only fetched in edit mode.
{
  const { test } = await import('node:test'); const assert = (await import('node:assert')).default; const fs = await import('node:fs'); const { createRequire } = await import('node:module');
  const rd = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8'), html = rd('blawg/index.html');
  // Cover every script loaded by the public home, including both reading views.
  const srcs = {};
  const visitorHtml = html.replace(/document\.write\([^\n]*/g, '');
  for (const [, path] of visitorHtml.matchAll(/<script\b[^>]*\bsrc=["'](app\/[\w-]+\.js)(?:\?[^"']*)?["']/g)) {
    srcs['blawg/' + path] = rd('blawg/' + path);
  }
  test('the home loads the Investigations reader alongside the map and Markdown', () => {
    for (const name of ['investigations', 'md', 'load', 'map']) assert.ok(srcs['blawg/app/' + name + '.js'], name);
  });
  let m, re = /<script>([\s\S]*?)<\/script>/g, n = 0; while ((m = re.exec(html))) srcs['blawg/index.html script ' + (++n)] = m[1];
  test('reader scripts: no newer regex syntax', () => { for (const [f, s] of Object.entries(srcs)) assert.ok(!/\(\?<[=!a-zA-Z]/.test(s), f + ' uses lookbehind or a named group'); });
  let acorn = null; for (const base of [import.meta.url, 'file:///opt/node-tools/node_modules/', 'file:///usr/lib/node_modules/']) { try { acorn = createRequire(base)('acorn'); break; } catch (e) {} }
  test('reader scripts parse as ES5', { skip: !acorn && 'acorn is not installed here' }, () => { for (const [f, s] of Object.entries(srcs)) { try { acorn.parse(s, { ecmaVersion: 5 }); } catch (e) { assert.fail(f + ': ' + e.message); } } });
  test('the page does not fetch the edit code for visitors', () => { assert.ok(!srcs['blawg/app/admin.js']); });

  // the plain pages: only what the reader shows, and up to date with the files
  const { staticFiles } = await import('../../blawg/editor/static.js'); const vm = await import('node:vm'); const win = {}; vm.runInNewContext(rd('blawg/app/md.js'), { window: win });
  test('plain pages: only live pieces in shown sections', () => {
    const text = { 'blawg/data/groups.json': JSON.stringify([{ id: 'a', name: 'Alpha', order: 1 }, { id: 'h', name: 'Hidden', order: 2, hidden: true }]),
      'blawg/data/pieces.json': JSON.stringify([{ id: 'one', title: 'One <b>', desc: 'd', group: 'a', state: 'live' }, { id: 'two', title: 'Secret Draft', group: 'a', state: 'draft' }, { id: 'three', title: 'Hidden Piece', group: 'h', state: 'live' }]),
      'blawg/data/site.json': JSON.stringify({ intro: 'Hello [x](piece:one) [y](piece:two)' }), 'blawg/data/sections.json': JSON.stringify({ intros: { a: 'About alpha', h: 'About hidden' } }) };
    const f = staticFiles({ text, md: { one: 'Body ==m== ![p](img/a.jpg) [t](piece:two)', two: 'draft words', three: 'hidden words' } }, win.BlawgMD.render, 'A<!--plain:start-->old<!--plain:end-->Z');
    assert.deepStrictEqual(Object.keys(f).sort(), ['blawg/index.html', 'blawg/read/one.html']);
    const all = Object.values(f).join('\n'); for (const bad of ['Secret Draft', 'Hidden', 'draft words', 'hidden words', 'About hidden', 'old']) assert.ok(!all.includes(bad), bad);
    assert.ok(f['blawg/index.html'].startsWith('A<!--plain:start--><div id="plain"') && f['blawg/index.html'].endsWith('<!--plain:end-->Z'));
    assert.ok(f['blawg/index.html'].includes('<a class="plink" href="read/one.html">x</a>') && f['blawg/index.html'].includes('One &lt;b&gt;') && !all.includes('About alpha'));
    assert.ok(f['blawg/read/one.html'].includes('<mark>m</mark>') && f['blawg/read/one.html'].includes('src="../img/a.jpg"'));
    assert.strictEqual(staticFiles({ text, md: {} }, win.BlawgMD.render, 'no markers')['blawg/index.html'], undefined);
  });
}
