import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../../blawg/editor/model.js';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

function small() {
  return M.docFromFiles({
    groups: [{ id: 'alpha', name: 'Alpha', order: 1, accent: 'orange', art: null }, { id: 'beta', name: 'Beta', order: 2, accent: 'teal', art: null }],
    pieces: [
      { id: 'one', title: 'One', desc: '', group: 'alpha', type: null, state: 'live', art: [], img: null, locked: false, body: true },
      { id: 'two', title: 'Two', desc: '', group: 'alpha', type: null, state: 'seed', art: [], img: null, locked: false, body: false },
      { id: 'three', title: 'Three', desc: '', group: 'beta', type: null, state: 'draft', art: [], img: null, locked: false, body: true },
    ],
    connections: [{ id: 'lk-001', ends: ['one', 'two'], text: '', label: '', state: 'live', quotes: { one: 'first words' } }],
    art: { library: [], assign: { piece: {}, type: {}, group: {} }, gallery: [] },
    site: { intro: 'Hello.' },
    bodies: { one: 'These are the first words of one.\n', three: 'Hidden text of three.\n' },
  });
}
const errorsOf = (doc, ops) => M.applyOps(doc, ops).results.flatMap((r) => r.errors);
const apply = (doc, ops) => { const r = M.applyOps(doc, ops); assert.deepEqual(r.results.flatMap((x) => x.errors), []); return r.doc; };

test('the real data files round-trip byte-identical', () => {
  const pieces = JSON.parse(read('blawg/data/pieces.json'));
  const bodies = Object.fromEntries(pieces.filter((p) => p.body).map((p) => [p.id, read(`blawg/pieces/${p.id}.md`)]));
  const doc = M.docFromFiles({ groups: JSON.parse(read('blawg/data/groups.json')), pieces, connections: JSON.parse(read('blawg/data/connections.json')),
    art: JSON.parse(read('blawg/data/art.json')), site: JSON.parse(read('blawg/data/site.json')), bodies });
  const out = M.serialize(doc).text;
  for (const f of ['pieces', 'connections', 'art', 'groups', 'site']) assert.equal(out[`blawg/data/${f}.json`], read(`blawg/data/${f}.json`), f);
});

test('loading keeps draft states, hidden categories and the intro', () => {
  const d = M.docFromFiles({ groups: [{ id: 'a', name: 'A', order: 1, hidden: true }], pieces: [{ id: 'p', title: 'P', group: 'a', state: 'draft', body: true }],
    connections: [{ id: 'lk-001', ends: ['p', 'q'], state: 'draft' }], art: null, site: null, bodies: { p: 'text' } });
  assert.deepEqual([d.groups[0].hidden, d.pieces[0].state, d.pieces[0].bodyText, d.connections[0].state, d.site.intro], [true, 'draft', 'text', 'draft', '']);
});

test('a hidden piece keeps its state and its text is written as a .md', () => {
  const s = M.serialize(small());
  const pieces = JSON.parse(s.text['blawg/data/pieces.json']);
  assert.deepEqual(pieces.map((p) => [p.id, p.state, p.body]), [['one', 'live', true], ['two', 'seed', false], ['three', 'draft', true]]);
  assert.deepEqual(Object.keys(s.md).sort(), ['one', 'three']);
  assert.equal(s.drafts, undefined);
});

test('categories: rename, hide, reorder, add, delete', () => {
  let doc = apply(small(), [
    { op: 'update', kind: 'group', id: 'alpha', set: { name: 'Alpha renamed', hidden: true, order: 2 } },
    { op: 'update', kind: 'group', id: 'beta', set: { order: 1 } },
    { op: 'create', kind: 'group', id: 'gamma', set: { name: 'Gamma' } },
  ]);
  assert.deepEqual(JSON.parse(M.serialize(doc).text['blawg/data/groups.json']), [
    { id: 'beta', name: 'Beta', order: 1, accent: 'orange', art: null },
    { id: 'alpha', name: 'Alpha renamed', order: 2, accent: 'teal', art: null, hidden: true },
    { id: 'gamma', name: 'Gamma', order: 3, accent: 'orange', art: null },
  ]);
  assert.match(errorsOf(doc, [{ op: 'delete', kind: 'group', id: 'alpha' }]).join(), /still has 2 pieces/);
  assert.match(errorsOf(doc, [{ op: 'create', kind: 'group', id: 'delta', set: { name: 'beta' } }]).join(), /duplicate category name/);
  assert.match(errorsOf(doc, [{ op: 'create', kind: 'group', id: 'delta', set: { name: '  ' } }]).join(), /needs a name/);
  doc = apply(doc, [{ op: 'delete', kind: 'group', id: 'gamma' }]);
  assert.deepEqual(doc.groups.map((g) => g.id).sort(), ['alpha', 'beta']);
});

test('the intro is a site op, shows in the diff and is serialized', () => {
  const a = small(), b = apply(a, [{ op: 'update', kind: 'site', set: { intro: 'New intro.' } }]);
  assert.equal(M.serialize(b).text['blawg/data/site.json'], '{\n "intro": "New intro."\n}\n');
  assert.deepEqual(M.diff(a, b).map((e) => [e.sign, e.kind, e.id]), [['~', 'site', 'intro']]);
  assert.match(errorsOf(a, [{ op: 'update', kind: 'site', set: { title: 'x' } }]).join(), /unknown site field/);
});

test('category changes show in the diff', () => {
  const a = small(), b = apply(a, [{ op: 'update', kind: 'group', id: 'beta', set: { hidden: true } }, { op: 'create', kind: 'group', id: 'gamma', set: { name: 'Gamma' } }]);
  assert.deepEqual(M.diff(a, b).map((e) => [e.sign, e.kind, e.id]), [['~', 'group', 'beta'], ['+', 'group', 'gamma']]);
});

test('linkOps: one connection per linked piece, none twice, stale passages cleared', () => {
  const doc = small();
  const body = 'Now it says [other words](piece:three) and [more](piece:three), plus [two](piece:two) and [ghost](piece:nope).';
  assert.deepEqual(M.pieceLinks(body).map((l) => l.id), ['three', 'three', 'two', 'nope']);
  const ops = M.linkOps(doc, 'one', body);
  assert.deepEqual(ops, [
    { op: 'create', kind: 'connection', id: 'lk-002', set: { ends: ['one', 'three'], text: '', label: '', state: 'live', quotes: { one: 'other words' } } },
    { op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: {} } },
  ]);
  const after = apply(doc, [{ op: 'update', kind: 'piece', id: 'one', set: { body } }, ...ops]);
  assert.deepEqual(after.connections.map((c) => [c.id, c.ends.join('+'), c.state]), [['lk-001', 'one+two', 'live'], ['lk-002', 'one+three', 'live']]);
  assert.deepEqual(M.linkOps(after, 'one', body), []);
});

test('linkOps: a link with blank words makes a connection with no passage, and it applies', () => {
  const doc = small();
  const body = 'These are the first words of one, and [ ](piece:three).';
  const ops = M.linkOps(doc, 'one', body);
  assert.deepEqual(ops, [{ op: 'create', kind: 'connection', id: 'lk-002', set: { ends: ['one', 'three'], text: '', label: '', state: 'live', quotes: {} } }]);
  const after = apply(doc, [{ op: 'update', kind: 'piece', id: 'one', set: { body } }, ...ops]);
  assert.deepEqual(after.connections.map((c) => [c.id, c.quotes]), [['lk-001', { one: 'first words' }], ['lk-002', {}]]);
});

test('linkOps: clearing a stale passage applies even when the other end is stale too', () => {
  const doc = M.docFromFiles({
    groups: [{ id: 'alpha', name: 'Alpha', order: 1 }],
    pieces: [{ id: 'one', title: 'One', group: 'alpha', state: 'live', body: true }, { id: 'two', title: 'Two', group: 'alpha', state: 'live', body: true }],
    connections: [{ id: 'lk-001', ends: ['one', 'two'], state: 'live', quotes: { one: 'first words', two: 'words two never had' } }],
    art: null, site: null, bodies: { one: 'These are the first words of one.\n', two: 'Two says something else.\n' },
  });
  const body = 'One was rewritten.';
  const ops = M.linkOps(doc, 'one', body);
  assert.deepEqual(ops, [{ op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: { two: 'words two never had' } } }]);
  const after = apply(doc, [{ op: 'update', kind: 'piece', id: 'one', set: { body } }, ...ops]);
  assert.deepEqual(after.connections[0].quotes, { two: 'words two never had' });
});

test('a connection update still checks the passages it touches', () => {
  const doc = apply(small(), [{ op: 'update', kind: 'connection', id: 'lk-001', set: { ends: ['one', 'two', 'three'] } }]);
  assert.match(errorsOf(doc, [{ op: 'update', kind: 'connection', id: 'lk-001', set: { ends: ['two', 'three'] } }]).join(), /not an end/);
  assert.match(errorsOf(doc, [{ op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: { one: 'words that are not there' } } }]).join(), /not found verbatim/);
  assert.match(errorsOf(doc, [{ op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: { one: 'first words', two: null } } }]).join(), /non-empty text/);
});

test('a shown piece can link to a hidden one, and a linked piece can be hidden', () => {
  const doc = small();
  assert.deepEqual(errorsOf(doc, [{ op: 'create', kind: 'connection', id: 'lk-002', set: { ends: ['one', 'three'], state: 'live' } }]), []);
  assert.deepEqual(errorsOf(doc, [{ op: 'update', kind: 'piece', id: 'one', set: { state: 'draft' } }]), []);
});

test('repo check: hidden text is allowed; bad names and orphan passages are not', () => {
  const s = M.serialize(small());
  const files = { ...s.text, 'blawg/pieces/one.md': s.md.one, 'blawg/pieces/three.md': s.md.three };
  assert.deepEqual(M.privacyCheck(files), []);
  assert.match(M.privacyCheck({ ...files, 'blawg/img/Bad Name.webp': { bytes: 10 } }).join('\n'), /not plain[\s\S]*webp/);
  assert.match(M.privacyCheck({ ...files, 'blawg/pieces/one.md': 'changed text\n' }).join('\n'), /passage anchored in "one" is not in its body/);
  assert.match(M.privacyCheck({ ...files, 'blawg/pieces/two.md': 'x\n' }).join('\n'), /has body:false/);
  assert.match(M.privacyCheck({ ...files, 'blawg/data/drafts.enc': '{}' }).join('\n'), /not plain/);
});

test('rebase covers categories and the intro', () => {
  const base = small();
  const theirs = apply(base, [{ op: 'update', kind: 'group', id: 'alpha', set: { name: 'Theirs' } }, { op: 'update', kind: 'site', set: { intro: 'Their intro.' } }]);
  const ops = [{ op: 'update', kind: 'group', id: 'alpha', set: { name: 'Mine', hidden: true } }, { op: 'update', kind: 'site', set: { intro: 'My intro.' } }];
  assert.deepEqual(M.rebase(base, theirs, ops).conflicts.map((c) => [c.kind, c.id, c.field]), [['group', 'alpha', 'name'], ['site', 'site', 'intro']]);
  assert.deepEqual(M.rebase(base, theirs, ops, { '0:name': 'theirs', '1:intro': 'mine' }).ops,
    [{ op: 'update', kind: 'group', id: 'alpha', set: { hidden: true } }, { op: 'update', kind: 'site', set: { intro: 'My intro.' } }]);
});
