import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import { loadSnapshot } from '../../blawg/editor/github.js';

const example = () => M.docFromFiles({
  groups: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', hidden: true }],
  pieces: [
    { id: 'open', title: 'Available', state: 'live', group: 'a' },
    { id: 'later', title: 'Future piece', state: 'seed', group: 'a' },
    { id: 'hidden', title: 'Hidden', state: 'live', group: 'b' },
    { id: 'busy', title: 'Busy', state: 'draft', group: 'a' },
  ],
  bodies: { open: 'Published', busy: 'Newer writing' },
});
const create = (set = {}, id = 'one') => ({
  op: 'create', kind: 'investigation', id, set: { title: 'One', section: M.sections[1], ...set },
});
const update = (set) => ({ op: 'update', kind: 'investigation', id: 'one', set });
const link = (id) => ({ id, label: 'Read ' + id, kind: 'related' });
function apply(doc, ops) {
  const result = M.applyOps(doc, ops);
  assert.deepEqual(result.results.flatMap((r) => r.errors), []);
  return result.doc;
}

test('multiple independent entries, intro, append, move, delete and changeset round trip', () => {
  const start = example();
  const ops = [
    { op: 'update', kind: 'investigations', set: { intro: 'Top' } },
    create({ body: 'First' }), create({ title: 'Two' }, 'two'),
    update({ title: 'Renamed', append: 'Second\n\nThird', order: 3, section: M.sections[2], planned: ['video'], links: [link('open')] }),
  ];
  const imported = M.parseImport(JSON.stringify(M.changeset(ops))).changeset;
  assert.deepEqual(M.checkChangeset(imported), []);
  const after = apply(start, imported.ops);
  assert.deepEqual(M.diff(start, after).map((d) => [d.kind, d.id]), [
    ['investigations', 'intro'], ['investigation', 'one'], ['investigation', 'two'],
  ]);
  assert.equal(M.investigation(after, 'one').body, 'First\n\nSecond\n\nThird');
  assert.equal(M.investigation(after, 'one').state, 'draft');
  assert.equal(M.investigation(after, 'one').order, 3);
  assert.deepEqual(M.publicInvestigations(after), { intro: 'Top', entries: [] });
  const end = apply(after, [{ op: 'delete', kind: 'investigation', id: 'two' }]);
  assert.equal(M.diff(after, end)[0].sign, '-');
  assert.equal(M.investigation(end, 'two'), undefined);
  assert.equal(start.investigations.entries.length, 0);
});

test('public projection excludes draft rows, their files, hidden groups, seeds and pending work', () => {
  const doc = apply(example(), [
    create({ state: 'live', planned: ['essay', 'video'], body: '![A](img/a.jpg) [words](piece:later)', links: ['open', 'hidden', 'later'].map(link) }),
    create({ title: 'Unpublished', body: '![B](img/b.png)' }, 'two'),
  ]);
  const files = M.serialize(doc).text;
  assert.deepEqual(M.privacyCheck(files), []);
  assert.doesNotMatch(files[M.PATHS.investigations], /Unpublished|b\.png|later|hidden/);
  const pub = JSON.parse(files[M.PATHS.investigations]);
  assert.deepEqual(pub.entries[0].links, [link('open')]);
  assert.equal(pub.entries[0].video, '');
  assert.deepEqual(M.docTextImages(doc), ['blawg/img/a.jpg']);
  assert.deepEqual(M.docTextImages(doc, true), ['blawg/img/a.jpg', 'blawg/img/b.png']);
  assert.equal(M.investigation(doc, 'one').links.length, 3);
  const bad = { ...files, [M.PATHS.investigations]: JSON.stringify(doc.investigations) };
  assert.ok(M.privacyCheck(bad).length);
  const after = apply(doc, [{ op: 'update', kind: 'piece', id: 'later', set: { state: 'live', body: 'Published' } }]);
  assert.equal(M.publicInvestigations(after).entries[0].links.length, 2);
  assert.match(M.publicInvestigations(after).entries[0].body, /piece:later/);
});

test('rejects private material, unknown fields, unavailable content and invalid URLs', () => {
  for (const set of [
    { title: ' ' }, { order: 0 }, { section: 'Unrecognized' }, { planned: ['video', 'video'] },
    { planned: ['unexpected'] }, { links: [link('missing')] }, { links: [{ ...link('open'), note: 'x' }] },
    { body: '{"inventory":[1]}' }, { refs: [] }, { note: 'x' }, { video: 'https://example.com/watch?v=abcdefghijk' },
    { demo: 'javascript:0' }, { state: 'live' }, { state: 'live', planned: ['essay'] }, { state: 'live', links: [link('hidden')] },
  ]) assert.ok(M.applyOps(example(), [create(set)]).errorCount, JSON.stringify(set));
  const doc = apply(example(), [create({ state: 'live', body: 'Text' })]);
  doc.investigations.entries[0].notes = 'x';
  assert.throws(() => M.serialize(doc), /unknown/);
  assert.throws(() => M.parseImport('{"inventory":[]}'), /Private/);
  assert.throws(() => M.docFromFiles({ investigations: { intro: '', entries: [], rows: [] } }), /unknown/);
  assert.equal(M.videoId('https://youtu.be/abcdefghijk?t=4'), 'abcdefghijk');
  assert.equal(M.videoId('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk');
  assert.equal(M.videoId('https://www.youtube.com/@user'), '');
  assert.equal(M.videoId('https://www.youtube.com.evil.invalid/watch?v=abcdefghijk'), '');
  assert.equal(M.validDemo('https://example.com/show'), true);
  assert.equal(M.validDemo('https://user@example.com'), false);
});

test('promotion reuses a matching empty seed and retains source paragraphs and a pending link', () => {
  const doc = apply(example(), [create({ state: 'live', title: 'Future Piece!', body: 'One\n\ntwo\n\nthree\n\nfour' })]);
  const promote = { op: 'promote', kind: 'investigation', id: 'one', set: { keep: 2, kind: 'essay' } };
  const result = M.applyOps(doc, [promote]);
  assert.equal(result.errorCount, 0);
  assert.deepEqual(result.ops.map((o) => [o.op, o.kind, o.id]), [['update', 'piece', 'later'], ['update', 'investigation', 'one']]);
  const after = result.doc;
  assert.equal(M.piece(after, 'later').bodyText, 'three\n\nfour');
  assert.equal(M.piece(after, 'later').state, 'draft');
  assert.equal(M.investigation(after, 'one').body, 'One\n\ntwo');
  assert.deepEqual(M.investigation(after, 'one').links.map((l) => l.kind), ['essay']);
  assert.equal(M.publicInvestigations(after).entries[0].links.length, 0);
  assert.deepEqual(apply(doc, result.ops), after);
  for (const options of [{ pieceId: 'busy' }, { pieceId: 'open' }, { keep: 4 }, { keep: -1 }, { group: 'gone' }]) {
    assert.throws(() => M.promotionOps(doc, 'one', options));
    const failed = M.applyOps(doc, [{ ...promote, set: options }]);
    assert.ok(failed.errorCount);
    assert.deepEqual(failed.doc, doc);
  }
  const copy = apply(doc, M.promotionOps(doc, 'one', { title: 'New', group: 'a', kind: 'post' }));
  assert.equal(M.piece(copy, 'new').bodyText, M.investigation(doc, 'one').body);
  assert.equal(M.investigation(copy, 'one').body, M.investigation(doc, 'one').body);
});

test('Markdown import and rebase use independent fields and preserve local creates', () => {
  const source = '---\nkind: investigation\nsection: Case Studies\ntitle: One\nplanned: post, video\n---\nBody';
  const ops = M.mdToChangeset(source, example()).ops;
  const base = apply(example(), ops);
  assert.deepEqual(M.investigation(base, 'one').planned, ['post', 'video']);
  const theirs = apply(base, [update({ body: 'Theirs' })]);
  const mine = [update({ body: 'Mine', order: 2 })];
  assert.equal(M.rebase(base, theirs, mine).conflicts[0].field, 'body');
  assert.deepEqual(M.rebase(base, theirs, mine, { '0:body': 'theirs' }).ops, [update({ order: 2 })]);
  const changes = [...ops, update({ append: 'Next' })];
  assert.deepEqual(M.rebase(example(), example(), changes).ops, changes);
  const collision = M.rebase(example(), theirs, changes);
  assert.deepEqual(collision.ops, []);
  assert.equal(collision.dropped.length, 2);
});

test('GitHub snapshot loads optional data without a request when absent', async () => {
  const gh = {
    getRef: async () => 'head', getCommit: async () => ({ tree: { sha: 'tree' } }),
    getTree: async () => [], getText: async () => '{"intro":"Board","entries":[]}',
  };
  const first = await loadSnapshot(gh, 'main');
  assert.deepEqual(M.docFromFiles(first.json).investigations, { intro: '', entries: [] });
  gh.getTree = async () => [{ path: M.PATHS.investigations, sha: 'board' }];
  const next = await loadSnapshot(gh, 'main');
  assert.deepEqual(M.docFromFiles(next.json).investigations, { intro: 'Board', entries: [] });
});

test('a deliberate open question can be published and later answered in place', () => {
  const first = apply(example(), [create({
    title: 'How far?', question: true, state: 'live', planned: ['short', 'essay'],
    tags: ['  Long    walks ', 'LONG WALKS', '', 'Maps'],
  })]);
  const row = M.publicInvestigations(first).entries[0];
  assert.equal(row.question, true);
  assert.deepEqual(Object.keys(row).sort(), ['id','order','planned','question','section','state','tags','title']);
  assert.deepEqual(row.tags, ['Long walks', 'Maps']);
  assert.deepEqual(row.planned, ['short', 'essay']);
  assert.deepEqual(M.privacyCheck(M.serialize(first).text), []);
  const second = apply(first, [update({ append: 'Three miles.' })]);
  const full = M.publicInvestigations(second).entries[0];
  assert.equal(full.id, row.id);
  assert.ok(!('question' in full));
  assert.equal(full.body, 'Three miles.');
  assert.deepEqual(full.tags, row.tags);
  assert.deepEqual(M.diff(first, second)[0].fields.map((f) => f.f), ['body', 'question']);
  for (const set of [{ question: 'true' }, { question: true, body: 'Already written' },
    { question: true, links: [link('open')] }, { question: true, demo: 'https://example.com/demo' }]) {
    assert.ok(M.applyOps(example(), [create(set)]).errorCount);
  }
  assert.ok(M.applyOps(second, [update({ body: '' })]).errorCount);
  const cleared = apply(second, [update({ body: '', question: true, tags: [] })]);
  assert.equal(M.publicInvestigations(cleared).entries[0].tags, undefined);
});

test('pieces without legacy groups are visible and ordered. Hidden groups remain hidden', () => {
  const start = example();
  const doc = apply(start, [
    { op: 'create', kind: 'piece', id: 'north', set: { title: 'North', tags: ['Map', 'map'], coreOrder: 1, state: 'live' } },
    { op: 'create', kind: 'piece', id: 'south', set: { title: 'South', group: null, coreOrder: 1, state: 'live' } },
    { op: 'create', kind: 'piece', id: 'west', set: { title: 'West', state: 'live' } },
    create({ state: 'live', links: ['north', 'south', 'hidden'].map(link) }),
  ]);
  assert.deepEqual(M.corePieces(doc).map((p) => p.id), ['north', 'south', 'open', 'west']);
  assert.deepEqual(M.publicInvestigations(doc).entries[0].links.map((l) => l.id), ['north', 'south']);
  assert.ok(!M.isPieceVisible(doc, { state: 'live', group: 'missing' }));
  assert.equal(M.defaultPieceGroup(doc), 'a');
  const files = M.serialize(doc).text;
  assert.deepEqual(M.privacyCheck(files), []);
  const restored = M.docFromFiles({ groups: doc.groups, pieces: JSON.parse(files[M.PATHS.pieces]), investigations: JSON.parse(files[M.PATHS.investigations]) });
  assert.deepEqual(M.piece(restored, 'north').tags, ['Map']);
  assert.equal(M.piece(restored, 'north').coreOrder, 1);
  const reset = apply(restored, [{ op: 'update', kind: 'piece', id: 'north', set: { coreOrder: null, tags: [] } }]);
  assert.deepEqual(M.corePieces(reset).map((p) => p.id), ['south', 'open', 'north', 'west']);
  assert.deepEqual(M.diff(restored, reset)[0].fields.map((f) => f.f), ['tags', 'coreOrder']);
});

test('Markdown changesets carry tags, questions and core order. Promotion keeps both sets of tags', () => {
  const start = example();
  const source = '---\nkind: investigation\ntitle: A question\nsection: Case Studies\nplanned: short, video\ntags: History, Architecture\nquestion: true\nstate: live\n---\n';
  const piece = '---\nkind: piece\ntitle: Future piece\nid: later\ntags: Mapping, history\ncoreOrder: 3.5\n---\n';
  const next = apply(start, [...M.mdToChangeset(source, start).ops, ...M.mdToChangeset(piece, start).ops]);
  const row = M.investigation(next, 'a-question');
  assert.equal(row.question, true);
  assert.deepEqual(row.tags, ['History', 'Architecture']);
  assert.deepEqual(row.planned, ['short', 'video']);
  const doc = apply(next, [
    { op: 'update', kind: 'investigation', id: row.id, set: { body: 'Here is the answer.' } },
    { op: 'promote', kind: 'investigation', id: row.id, set: { pieceId: 'later', kind: 'post' } },
  ]);
  assert.deepEqual(M.piece(doc, 'later').tags, ['Mapping', 'history', 'Architecture']);
  assert.equal(M.piece(doc, 'later').coreOrder, 3.5);
  assert.deepEqual(M.investigation(doc, row.id).tags, row.tags);
});

test('private plan fragments and malformed metadata cannot enter either public data file', () => {
  const doc = apply(example(), [create({ state: 'live', body: 'Writing.' })]);
  const marker = 'blawg.editorial/1';
  for (const tags of [marker, [marker], ['{"sourceIds":[1]}'], ['{"editorNote":"private"}'], [{ note: 'x' }], ['{"legacyBoard":[]}']]) {
    assert.ok(M.applyOps(doc, [update({ tags })]).errorCount);
    assert.ok(M.applyOps(doc, [{ kind: 'piece', id: 'open', op: 'update', set: { tags } }]).errorCount);
  }
  for (const coreOrder of [false, 0, -1, Infinity, '1']) {
    assert.ok(M.applyOps(doc, [{ kind: 'piece', id: 'open', op: 'update', set: { coreOrder } }]).errorCount);
  }
  assert.throws(() => M.parseImport(JSON.stringify({ meta: { schema: marker } })), /Private/);
  const files = M.serialize(doc).text;
  for (const metadata of [{ sourceIds: [] }, { tags: [marker] }, { tags: ['Tag', 'tag'] }, { coreOrder: -1 }]) {
    const pieces = JSON.parse(files[M.PATHS.pieces]);
    Object.assign(pieces[0], metadata);
    assert.ok(M.privacyCheck({ ...files, [M.PATHS.pieces]: JSON.stringify(pieces) }).length);
  }
});
