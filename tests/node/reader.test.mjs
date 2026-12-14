import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// load.js and md.js are browser scripts. Run them in a bare context and take what they put on window.
function loadReader() {
  const win = {};
  const ctx = { window: win, document: { getElementById: () => null }, fetch: () => Promise.reject(new Error('offline')), console: { error() {} } };
  for (const f of ['load.js', 'md.js']) vm.runInNewContext(fs.readFileSync(new URL('../../blawg/app/' + f, import.meta.url), 'utf8'), ctx);
  return win;
}
const plain = (x) => JSON.parse(JSON.stringify(x));   // objects from the vm context have another realm's prototypes
const groups = (n, hidden = []) => Array.from({ length: n }, (_, i) => ({ id: 'g' + (i + 1), name: 'Group ' + (i + 1), order: i + 1, accent: i % 2 ? 'teal' : 'orange', art: null, ...(hidden.includes(i + 1) ? { hidden: true } : {}) }));
const piece = (id, group, state) => ({ id, title: id, desc: '', group, type: null, state, art: [], img: null, locked: false, body: false });

test('layout keeps only live pieces in categories that are not hidden', () => {
  const { BlawgLayout } = loadReader();
  const D = BlawgLayout(groups(3, [2]), [piece('a', 'g1', 'live'), piece('b', 'g1', 'seed'), piece('c', 'g1', 'draft'), piece('d', 'g2', 'live'), piece('e', 'g3', 'live'), piece('f', null, 'live')], [], null, 'left');
  assert.deepEqual(plain(D.groups.map((g) => [g.id, g.order, g.n])), [['g1', 1, 1], ['g3', 2, 1]]);
  assert.deepEqual(plain(D.pieces.map((p) => p.id)), ['a', 'e']);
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
