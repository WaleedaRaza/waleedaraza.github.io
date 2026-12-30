import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import * as O from '../../blawg/editor/operator.js';

function fixture() {
  const doc = M.docFromFiles({
    groups: [{ id: 'field', name: 'Field work', order: 1 }],
    pieces: [
      { id: 'stream', title: 'Stream', state: 'seed', group: 'field' },
      { id: 'atlas', title: 'Water atlas', state: 'live', group: 'field' },
    ],
    bodies: { atlas: 'Follow the trail.' },
    investigations: {
      intro: 'A field journal.',
      entries: [{
        id: 'brook', title: 'Stream', state: 'live', section: 'Case Studies', order: 1,
        body: 'Around the bend.\n\nHere is the bridge.\n\nThree miles south.',
        links: [], planned: ['essay'], video: '', demo: '',
      }],
    },
  });
  doc._knownFiles = ['blawg/img/bridge.jpg'];
  return doc;
}
const change = (session, ...ops) => O.runTool(session, 'change', { ops });
const update = (set) => ({ op: 'update', kind: 'investigation', id: 'brook', set });
const entry = (s) => s.doc.investigations.entries.find((e) => e.id === 'brook');
const success = (r) => assert.equal(r.isError, false, r.text);

test('Operator distinguishes entries, pieces and the editable page intro', () => {
  const s = O.createSession(fixture());
  const index = O.siteIndex(s.doc);
  assert.match(index, /@i:brook \| Stream/);
  assert.match(index, /stream \| Stream \| field \| - \| seed \| 0 chars/);
  assert.doesNotMatch(index, /Here is the bridge/);
  const read = O.runTool(s, 'read', { targets: ['@investigations', '@i:brook'] });
  assert.match(read.text, /A field journal\.[\s\S]*"planned":\["essay"\][\s\S]*Here is the bridge/);
  const search = (query, scope) => O.runTool(s, 'search', { query, scope }).text;
  assert.match(search('bridge'), /@i:brook/);
  assert.match(search('field journal'), /@investigations/);
  assert.match(search('Stream', 'pieces'), /stream \(Stream\)/);
  assert.doesNotMatch(search('Stream', 'investigations'), /stream \(Stream\)/);
  success(O.runTool(s, 'edit_text', { target: '@investigations', find: 'field', replace: 'river' }));
  success(O.runTool(s, 'edit_text', { target: '@i:brook', find: 'Here', replace: 'There' }));
  assert.equal(s.doc.investigations.intro, 'A river journal.');
  assert.match(entry(s).body, /There is the bridge/);
  assert.equal(M.piece(s.doc, 'stream').bodyText, '');
  assert.equal(s.doc.site.intro, '');
  assert.equal(O.runTool(s, 'edit_text', { target: '@i:brook', find: 'essay', replace: 'post' }).isError, true);
  const fields = O.review(s.start, s.doc).map((r) => r.field);
  assert.deepEqual(fields.sort(), ['body', 'intro']);
});

test('Operator rejects private working data before calling a provider or changing the document', async () => {
  const s = O.createSession(fixture());
  const input = JSON.stringify({ inventory: [], rows: [] });
  let called = false;
  await assert.rejects(O.runCommand(s, input, { keys: { anthropic: 'test' }, fetchFn: () => { called = true; } }), /private working document/);
  assert.equal(called, false);
  assert.equal(change(s, update({ body: input })).isError, true);
  assert.equal(change(s, update({ note: 'editor only' })).isError, true);
  assert.deepEqual(s.doc, s.start);
});

test('move, plan, append and link together; failed batches and missing images leave no changes', () => {
  const s = O.createSession(fixture());
  const initial = entry(s).body;
  const links = [{ id: 'atlas', label: 'Water atlas', kind: 'related' }];
  const append = 'First stop.\n\nSecond stop.\n\n![Bridge](img/bridge.jpg)';
  const move = update({ section: 'Ideas & Arguments', planned: ['essay', 'video'], links, append });
  assert.equal(change(s, move, update({ section: 'Unknown' })).isError, true);
  assert.equal(change(s, update({ append: '![Missing](img/missing.jpg)' })).isError, true);
  assert.equal(s.ops.length, 0);
  assert.equal(entry(s).body, initial);
  success(change(s, move));
  assert.equal(entry(s).section, 'Ideas & Arguments');
  assert.equal(entry(s).body, initial + '\n\n' + append);
  assert.deepEqual(entry(s).planned, ['essay', 'video']);
  assert.equal(entry(s).video, '');
  assert.deepEqual(entry(s).links, links);
  assert.deepEqual(M.applyOps(s.start, s.ops).doc, s.doc);
  success(change(s, update({ title: 'A newly invented name', links: [{ ...links[0], label: 'Words never supplied before' }] })));
  const marked = O.review(s.start, s.doc, [append]).filter((r) => r.foreign.length);
  assert.deepEqual(marked.map((r) => r.field).sort(), ['link 1 label', 'title']);
});

test('promote into an empty seed, retain the opening, review and replay without overwriting a piece', () => {
  const s = O.createSession(fixture());
  const promote = (set) => ({ op: 'promote', kind: 'investigation', id: 'brook', set: { kind: 'essay', group: 'field', ...set } });
  assert.equal(change(s, promote({ pieceId: 'atlas', keep: 2 })).isError, true);
  assert.equal(s.ops.length, 0);
  success(change(s, promote({ keep: 2 })));
  assert.equal(s.doc.pieces.length, 2);
  assert.equal(entry(s).body.trim(), 'Around the bend.\n\nHere is the bridge.');
  assert.ok(entry(s).links.some((l) => l.id === 'stream' && l.kind === 'essay'));
  assert.equal(M.piece(s.doc, 'stream').state, 'draft');
  assert.equal(M.piece(s.doc, 'stream').bodyText.trim(), 'Three miles south.');
  assert.equal(M.piece(s.doc, 'atlas').bodyText, 'Follow the trail.');
  assert.ok(s.ops.length >= 2 && s.ops.every((op) => op.op !== 'promote'));
  const cs = M.parseImport(JSON.stringify(M.changeset(s.ops))).changeset;
  assert.deepEqual(M.checkChangeset(cs), []);
  assert.deepEqual(M.applyOps(s.start, cs.ops).doc, s.doc);
  const moved = O.review(s.start, s.doc).find((r) => r.kind === 'piece' && r.field === 'body');
  assert.deepEqual(moved.foreign, []);
  assert.equal(change(s, promote({ pieceId: 'stream' })).isError, true);
});

test('bulk creation, pagination, state changes and deletion use the same session', () => {
  const s = O.createSession(fixture());
  const batch = Array.from({ length: 41 }, (_, i) => ({
    op: 'create', kind: 'investigation', id: 'map-' + i,
    set: { title: 'Map ' + i, section: 'Case Studies', body: 'An isolated tributary.' },
  }));
  success(change(s, ...batch));
  const found = O.runTool(s, 'search', { query: 'TRIBUTARY', offset: 20 }).text;
  assert.equal(found.match(/@i:map-/g).length, 20);
  assert.match(found, /offset 40/);
  const find = (id) => s.doc.investigations.entries.find((e) => e.id === id);
  assert.equal(find('map-0').state, 'draft');
  success(change(s, { ...update({ state: 'live', order: 1 }), id: 'map-0' }, { op: 'delete', kind: 'investigation', id: 'map-2' }));
  assert.equal(find('map-0').state, 'live');
  assert.equal(find('map-0').order, 1);
  assert.equal(find('map-2'), undefined);
  assert.equal(s.doc.pieces.length, s.start.pieces.length);
});

test('Operator arranges Core, tags pieces and entries, and advances an open question without a category', () => {
  const s = O.createSession(fixture());
  const entry = { kind: 'investigation', id: 'paths' };
  success(change(s,
    { ...entry, op: 'create', set: { title: 'Which path?', section: 'Ideas & Arguments', state: 'live', question: true, tags: ['Footpaths'], planned: ['short'] } },
    { kind: 'piece', id: 'atlas', op: 'update', set: { coreOrder: 3, tags: ['Footpaths'] } },
  ));
  assert.match(O.siteIndex(s.doc), /@i:paths .*live question .*short .*Footpaths/);
  const search = O.runTool(s, 'search', { query: 'footpaths' });
  assert.match(search.text, /atlas \(Water atlas\)/);
  assert.match(search.text, /@i:paths/);
  const read = O.runTool(s, 'read', { targets: ['@i:paths'] });
  assert.match(read.text, /"question":true/);
  success(change(s,
    { ...entry, op: 'update', set: { append: 'Take the left turn.' } },
    { ...entry, op: 'promote', set: { kind: 'essay', coreOrder: 1 } },
  ));
  const piece = M.piece(s.doc, 'which-path');
  assert.equal(piece.group, null);
  assert.equal(piece.coreOrder, 1);
  assert.deepEqual(piece.tags, ['Footpaths']);
  assert.deepEqual(M.applyOps(s.start, s.ops).doc, s.doc);
});
