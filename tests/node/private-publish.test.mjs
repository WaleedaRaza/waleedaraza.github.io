import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import { publicDoc, privateRemainder } from '../../blawg/editor/private-publish.js';

import {deviceCopy,restoreDevice} from '../../blawg/editor/investigation-drafts.js';

const link = id => ({ id, label: id, kind: 'related' });
const entry = (id, extra) => ({
  id, title: id, body: 'An observation', order: 1, section: M.sections[0],
  state: 'live', planned: [], links: [], video: '', demo: '', ...extra,
});
function original() {
  return M.docFromFiles({
    pieces: [
      { id: 'example', title: 'Example', state: 'live', tags: ['Study'], coreOrder: 1 },
      { id: 'other', title: 'Other', state: 'live' },
      { id: 'seed', title: 'Seed', state: 'seed' },
      { id: 'older', title: 'Older text', state: 'draft' },
    ],
    bodies: { example: 'Published text\n', other: 'Second text\n', older: 'Existing draft\n' },
    connections: [
      { id: 'prior', ends: ['example', 'seed'], text: 'Old link', state: 'live' },
      { id: 'paired', ends: ['example', 'other'], text: 'Also related', state: 'live' },
    ],
    site: { intro: 'A [mention](piece:seed)' }, featured: { pieces: ['example'] },
    investigations: { intro: '', entries: [entry('note', { links: [link('example')] })] },
  });
}
function check(doc) {
  const { text, md } = M.serialize(doc);
  const files = { ...text };
  for (const [id, body] of Object.entries(md)) files[M.PATHS.md(id)] = body;
  assert.deepEqual(M.privacyCheck(files), []);
  assert.doesNotMatch(JSON.stringify(files), /private-/);
}
function restore(pub, doc, files = {}) {
  const ops = M.clone(privateRemainder(pub, doc));
  const applied = M.applyOps(pub, ops, files);
  assert.deepEqual(applied.results.flatMap(r => r.errors), []);
  return applied.doc;
}

test('legacy drafts and seed references disappear from the public tree, round-tripping privately', () => {
  const base = original(), before = M.clone(base);
  const pub = publicDoc(base, base);
  assert.deepEqual(pub.pieces.map(p=>p.id),['example','other']);
  assert.deepEqual(pub.connections.map(c=>c.id),['paired']);
  assert.equal(pub.site.intro,'A mention');
  assert.equal(M.serialize(pub).md.older,undefined);
  const restored=restore(pub,base);
  assert.deepEqual(M.diff(restored,base),[]);
  assert.deepEqual(M.serialize(publicDoc(pub,restored)),M.serialize(pub));
  assert.deepEqual(base, before);
  check(pub);
});

test('a mixed publish keeps legacy drafts private and edits replay in dependency order', () => {
  const base = original(), doc = M.clone(base);
  Object.assign(M.piece(doc, 'seed'), { title: 'private-seed', bodyText: 'private-text', tags: ['private-tag'] });
  M.piece(doc, 'older').bodyText = 'private-change';
  doc.groups.push({ id: 'private-group', name: 'private-category', order: 1, hidden: true, intro: '', accent: 'orange', art: null });
  doc.art.library.push({ id: 'private-picture', kind: 'img', name: 'private-title', src: 'blawg/art/private-drawing.png' });
  doc.art.assign.group['private-group'] = 'private-picture';
  doc.pieces.push({
    ...M.newPiece('private-first'), title: 'private-title', group: 'private-group',
    bodyText: 'private-words ![ink](img/private-note.png)', img: 'blawg/img/private-note.png', art: ['private-picture'],
  });
  doc.connections.push({
    id: 'private-link', ends: ['private-first', 'example'], state: 'live',
    text: 'private-text', label: 'private-label', quotes: { 'private-first': 'private-words' },
  });
  doc.investigations.entries.push(entry('private-entry', { state: 'draft', links: [link('private-first')] }));
  Object.assign(M.piece(doc, 'example'), { title: 'Revised', bodyText: 'Fresh copy\n', corePreview: 'Preview' });
  const before = M.clone(doc), pub = publicDoc(base, doc);
  assert.deepEqual(doc, before);
  assert.deepEqual(base, original());
  assert.deepEqual(pub.pieces.slice(2), []);
  assert.deepEqual(pub.pieces[0], doc.pieces[0]);
  assert.deepEqual(M.docTextImages(pub), []);
  check(pub);
  const restored = restore(pub, doc, { 'blawg/art/private-drawing.png': {}, 'blawg/img/private-note.png': {} });
  assert.deepEqual(M.diff(restored, doc), []);
  assert.deepEqual(M.serialize(publicDoc(pub, restored)), M.serialize(pub));
});

test('hiding a live piece can never replace its last published text with new private material', () => {
  const base = original(), doc = M.clone(base);
  Object.assign(doc.pieces[0], { state: 'draft', title: 'private-title', bodyText: 'private-word', img: 'blawg/img/private-file.jpg' });
  delete doc.pieces[0].tags;
  delete doc.pieces[0].coreOrder;
  Object.assign(doc.connections[1], { state: 'draft', label: 'private-label', quotes: { example: 'private-word' } });
  const pub = publicDoc(base, doc);
  assert.deepEqual(M.corePieces(pub).map(p => p.id), ['other']);
  assert.equal(M.piece(pub,'example'), undefined);
  assert.equal(M.serialize(pub).md.example, undefined);
  assert.deepEqual(pub.connections,[]);
  assert.deepEqual(pub.site.featured,[]);
  assert.deepEqual(pub.investigations.entries[0].links, []);
  check(pub);
  assert.deepEqual(M.diff(restore(pub, doc, { 'blawg/img/private-file.jpg': {} }), doc), []);
});

test('mixed links, site passages and public media reveal only available targets', () => {
  const base = original(), doc = M.clone(base);
  doc.art.library.push({ id: 'public-art', kind: 'img', name: 'Public', src: 'blawg/art/public.png' });
  doc.art.gallery.push('public-art');
  doc.pieces.push({ ...M.newPiece('private-target'), title: 'private-title' });
  const mixed = '[private-title](piece:private-target) [Other](piece:other) [private-absent](piece:gone)';
  Object.assign(doc.site, { intro: mixed, tvIntro: mixed, browseIntro: mixed, featured: ['other', 'private-target'] });
  Object.assign(doc.pieces[0], { desc: mixed, corePreview: mixed, bodyText: mixed });
  doc.investigations.intro = mixed;
  doc.investigations.entries.push(entry('sample', { body: mixed, excerpt: mixed, links: [link('private-target'), link('other')] }));
  const pub = publicDoc(base, doc);
  check(pub);
  assert.deepEqual(pub.site.featured, ['other']);
  assert.deepEqual(pub.art.library, doc.art.library);
  assert.deepEqual(M.investigation(pub, 'sample').links, [link('other')]);
  for (const s of [pub.site.intro, pub.site.tvIntro, pub.site.browseIntro, pub.pieces[0].bodyText, pub.investigations.intro, M.investigation(pub,'sample').excerpt]) {
    assert.match(s, /\[Other\]\(piece:other\)/);
  }
  assert.deepEqual(M.diff(restore(pub, doc), doc), []);
});

test('a link-only entry can be recovered privately after its target is hidden', () => {
  const base = original();
  base.investigations.entries[0].body = '';
  const doc = M.clone(base);
  doc.pieces[0].state = 'draft';
  const pub = publicDoc(base, doc);
  assert.deepEqual(pub.investigations.entries, []);
  assert.deepEqual(restore(pub, doc).investigations.entries, [{ ...doc.investigations.entries[0], state: 'draft' }]);
});

test('standalone editor keeps hidden Core work and private images on the device',()=>{
  const base=original(),doc=M.clone(base);
  Object.assign(M.piece(doc,'seed'),{title:'private-seed',bodyText:'private-markdown',img:'blawg/img/private-cover.png'});
  const published=publicDoc(base,doc);
  const copy=deviceCopy(doc,{'blawg/img/private-cover.png':'bytes'},published);
  assert.equal(copy.files['blawg/img/private-cover.png'],'bytes');
  const fresh=M.clone(published);
  fresh.site.tvIntro='Subsequent GitHub change';
  restoreDevice(fresh,copy);
  assert.deepEqual(M.piece(fresh,'seed'),M.piece(doc,'seed'));
  assert.equal(fresh.site.tvIntro,'Subsequent GitHub change');
  check(publicDoc(published,fresh));
  const conflict=M.clone(published);
  conflict.site.intro='GitHub revised this passage';
  assert.throws(()=>restoreDevice(conflict,copy),/GitHub changed/);
  assert.equal(conflict.site.intro,'GitHub revised this passage');
});

test('migrating a local snapshot keeps valid new entries in their authored state', () => {
  const base = original(), device = M.clone(base);
  device.investigations.entries.push(entry('new'), entry('question', { body: '', question: true }),
    entry('pointer', { body: '', links: [link('example')] }));
  assert.deepEqual(M.diff(restore(base, device), device), []);
});

test('rebase tolerates Windows line endings in Markdown while flagging a change to even one word', () => {
  const local = original(), remote = original();
  M.piece(local,'example').bodyText = 'Published text\r\n';
  const change = [{op:'update', kind:'piece', id:'example', set:{body:'Local revision\r\n'}}];
  const clean = M.rebase(local,remote,change);
  assert.deepEqual(clean.conflicts,[]);
  assert.equal(clean.ops[0].set.body,change[0].set.body);
  M.piece(remote,'example').bodyText = 'Published revision\n';
  assert.equal(M.rebase(local,remote,change).conflicts[0].field,'body');
});

