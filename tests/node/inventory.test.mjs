import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import { reviewCommands } from '../../blawg/editor/review-operator.js';
import { writingRows, coreSave, entrySave, batchSave, pieceKey, LIVE, blank } from '../../blawg/editor/writing.js';
import {
  INV, CORE, INSIDE, FULL, OPEN, HIDDEN, validatePlan, prepareInventory,
  orderedRows, inventoryView, reviseInventory, siblings, positioningOps,
} from '../../blawg/editor/inventory-model.js';

test('offline changesets can update private records and pass selected edits through the native Operator', () => {
  const s=start();
  const result=reviewCommands(s.plan,s.doc,{changeset:1,ops:[
    {op:'update',kind:'inventory',id:'src-b',set:{editorNote:'offsite-corrected',addTags:['Hidden']}},
    {op:'update',kind:'inventory',id:'src-a',set:{addTags:['New'],addFormats:['Video essay'],append:'Paragraph two',linkPiece:'paper'}},
    {op:'update',kind:'investigation',id:'original',set:{append:'Paragraph three'}}
  ]});
  assert.equal(view(result,'src-b').editorNote,'offsite-corrected');
  const e=M.investigation(result.doc,'original');
  assert.match(e.body,/Earlier text\n\nParagraph two\n\nParagraph three/);
  assert.deepEqual(e.planned,['essay','video']);
  assert.equal(e.links.length,1);
  assert.deepEqual(e.tags,['New']);
  assert.doesNotMatch(JSON.stringify(result.ops),/offsite|src-a|src-b|Hidden/);
  assert.deepEqual(M.publicInvestigations(apply(s.doc,result.ops)),M.publicInvestigations(result.doc));
});
test('reader text format is independent of plans, validates and can return to inline', () => {
  const s=start();
  const result=reviewCommands(s.plan,s.doc,{changeset:1,ops:[
    {op:'update',kind:'inventory',id:'src-a',set:{textFormat:'post',excerpt:'My [source](piece:seed)',addFormats:['Video essay']}}
  ]});
  const projected=d=>M.publicInvestigations(d).entries.find(x=>x.id==='original');
  assert.equal(view(result,'src-a').textFormat,'post');
  assert.equal(projected(result.doc).textFormat,'post');
  assert.equal(view(result,'src-a').excerpt,'My [source](piece:seed)');
  assert.equal(projected(result.doc).excerpt,'My source');
  assert.ok(!('excerpt' in projected(edit(result,'src-a',{excerpt:''}).doc)));
  assert.ok(projected(result.doc).planned.includes('video'));
  const change=textFormat=>[{op:'update',kind:'investigation',id:'original',set:{textFormat}}];
  const withImage=edit(result,'src-a',{excerpt:'![Front](img/front.jpg)'});
  assert.ok(M.docTextImages(withImage.doc).includes('blawg/img/front.jpg'));
  const essay=apply(result.doc,change('essay'));
  assert.equal(projected(essay).textFormat,'essay');
  assert.ok(!('textFormat' in projected(apply(essay,change('entry')))));
  assert.equal(M.applyOps(essay,change('video'),{}).errorCount,1);
  assert.throws(()=>edit(s,'src-a',{textFormat:'video'}));
});

test('bad mixed changesets never apply even the first private edit', () => {
  const s=start(), before=M.clone(s.plan);
  assert.throws(()=>reviewCommands(s.plan,s.doc,{changeset:1,ops:[
    {op:'update',kind:'inventory',id:'src-b',set:{editorNote:'correction'}},
    {op:'update',kind:'investigation',id:'missing',set:{title:'Missing'}}
  ]}));
  assert.deepEqual(s.plan,before);
});
test('moving a public row by rank keeps sibling order and ignores hidden material', () => {
  const s=start();
  const rows=siblings(s.doc,'investigation',section);
  const last=rows.at(-1);
  const after=apply(s.doc,[{op:'update',kind:'investigation',id:last.id,set:{order:1}},
    ...positioningOps(s.doc,'investigation',last.id,1,section)]);
  assert.deepEqual(siblings(after,'investigation',section).map(r=>r.id),[last,...rows.slice(0,-1)].map(r=>r.id));
  assert.deepEqual(siblings(after,'investigation',section).map(r=>r.order),[1,2,3]);
});

// Synthetic sources and public records intentionally have different identifiers.
const [section, other] = M.sections;
const decision = (id, extra = {}) => ({
  id, sourceIds: [id], title: 'Example', section, destination: INV, preview: OPEN,
  tags: [], formats: ['Entry'], editorNote: 'offsite-only', ...extra,
});
const live = (id, extra = {}) => ({
  id, title: 'Example', section, body: 'Current text', order: 1, state: 'live',
  planned: [], links: [], video: '', demo: '', ...extra,
});
const doc = (...entries) => M.docFromFiles({
  pieces: [{ id: 'paper', title: 'Published piece', state: 'live' }, { id: 'seed', title: 'Seed', state: 'seed' }],
  bodies: { paper: 'Published text' }, investigations: { intro: '', entries },
});
function plan() {
  return {
    meta: { schema: 'blawg.editorial/1', private: true, publish: false, coreIds: ['paper'] },
    sources: [
      { id: 'src-a', uuid: 'origin-a', text: 'offsite-source' },
      { id: 'src-b', uuid: 'origin-b' },
      { id: 'src-c', uuid: 'origin-c', publicNow: { kind: 'piece', pieceId: 'paper' } },
    ],
    decisions: [
      decision('src-a', { legacyId: 'original', preview: FULL, formats: ['Entry', 'Essay'] }),
      decision('src-b', { title: 'Unpublished idea', preview: HIDDEN, legacyId: 'later' }),
      decision('src-c', { destination: CORE, preview: 'Keep live', tags: ['Topic'] }),
    ],
    companions: [
      decision('part-b', { sourceIds: ['src-b', 'src-a'], title: 'Other?', section: other }),
      decision('part-a', { sourceIds: ['src-a'], title: 'Related?' }),
      decision('part-c', { sourceIds: ['src-a'], title: 'Related?', formats: ['Entry', 'Reel / Short'] }),
    ],
    legacyBoard: [
      { id: 'original', title: 'Example', markdown: 'Earlier text', linkLabels: [['paper', 'Further reading']] },
      { id: 'later', markdown: 'Unpublished text' },
    ],
    pieceRegister: [{ pieceId: 'paper' }],
  };
}
function apply(base, ops) {
  const result = M.applyOps(base, ops);
  assert.deepEqual(result.results.flatMap(r => r.errors), []);
  return result.doc;
}
function start(base = doc()) {
  const { plan: next, ops } = prepareInventory(plan(), base);
  return { plan: next, doc: apply(base, ops) };
}
function edit(state, id, set) {
  const { plan: next, ops } = reviseInventory(state.plan, state.doc, [{ id, set }]);
  return { plan: next, doc: apply(state.doc, ops), ops };
}
const view = (state, id) => inventoryView(state.plan, state.doc).find(r => r.id === id);

test('Writing includes every source, treatment, native piece and independent entry exactly once per ID', () => {
  const s=start(doc(live('unmapped')));
  const ids=writingRows(s.plan,s.doc).map(r=>r.id);
  assert.deepEqual(ids.sort(),['src-a','src-b','src-c','part-a','part-b','part-c','piece:paper','piece:seed','entry:unmapped'].sort());
  const newEntry=entrySave(s.plan,s.doc,blank(),{...blank(),title:'Another text',body:'Manuscript',formats:['Entry','Video essay']});
  const edited=apply(s.doc,newEntry.ops);
  const row=writingRows(s.plan,edited).find(r=>r.id===newEntry.id);
  assert.equal(row.body,'Manuscript');
  assert.deepEqual(row.formats,['Entry','Video essay']);
  assert.doesNotMatch(JSON.stringify(M.publicInvestigations(edited)),/Manuscript/);
});

test('Core can reuse a seed, position it, attach a preview, link it and leave the entry intact', () => {
  const s=start(), source=view(s,'src-a');
  const input={pieceId:'seed',title:'Independent essay',type:'Essay',tags:['Ideas','Ideas'],
    body:'Longer work',corePreview:'Opening ![One](img/one.jpg)',order:1,preview:LIVE,editorNote:'offsite-new',link:true};
  const result=coreSave(s.plan,s.doc,source,input);
  const after=apply(s.doc,result.ops), piece=M.piece(after,'seed');
  assert.equal(result.id,pieceKey('seed'));
  assert.equal(after.pieces.length,s.doc.pieces.length);
  assert.equal(piece.type,'Essay');
  assert.equal(piece.corePreview,input.corePreview);
  assert.equal(piece.desc,M.piece(s.doc,'seed').desc);
  assert.ok(M.docTextImages(after).includes('blawg/img/one.jpg'));
  assert.deepEqual(piece.tags,['Ideas']);
  assert.deepEqual(M.corePieces(after).map(p=>p.id),['seed','paper']);
  assert.equal(M.investigation(after,'original').body,'Earlier text');
  assert.ok(M.investigation(after,'original').links.some(l=>l.id==='seed'));
  assert.equal(view({plan:result.plan,doc:after},'src-a').destination,INV);
  assert.equal(view(s,'src-a').editorNote,'offsite-only');
  assert.doesNotMatch(JSON.stringify(result.ops),/offsite|src-a/);
  const hide=coreSave(result.plan,after,{id:result.id},{...input,preview:HIDDEN});
  const hidden=apply(after,hide.ops);
  assert.deepEqual(M.corePieces(hidden).map(p=>[p.id,p.coreOrder]),[['paper',1]]);
  assert.equal(M.piece(hidden,'seed').bodyText,input.body);
});

test('Core rejects an empty manuscript, duplicate title or nonexistent rank before changing a record', () => {
  const s=start(), row=view(s,'src-b'), before=M.clone(s);
  const promote=set=>coreSave(s.plan,s.doc,row,{title:'Fresh',preview:LIVE,body:'Full text',tags:[],corePreview:'',...set});
  assert.throws(()=>promote({body:' '}),/full piece/);
  assert.throws(()=>promote({title:'Published piece'}),/already exists/);
  assert.throws(()=>promote({order:3}),/position/);
  assert.deepEqual(s,before);
});

test('an export must be private with one decision per source and one owner per legacy and reader ID', () => {
  validatePlan(plan());
  for (const damage of [
    p => { p.meta.publish = true; },
    p => { p.meta.private = false; },
    p => { p.meta.schema = 'unknown'; },
    p => { p.sources[1].uuid = p.sources[0].uuid; },
    p => { p.decisions.pop(); },
    p => { p.companions[0].sourceIds = ['absent']; },
    p => { p.companions[0].id = p.decisions[0].id; },
    p => { p.companions[0].legacyId = 'original'; },
    p => { delete p.decisions[1].legacyId; },
    p => { p.decisions[0].entryId = p.companions[1].entryId = 'occupied'; },
    p => { p.pieceRegister.push({ pieceId: 'paper' }); },
  ]) {
    const bad = plan(); damage(bad);
    assert.throws(() => validatePlan(bad), String(damage));
  }
});

test('reconciliation keeps companion order per first source, section order, public IDs and native links', () => {
  const input = plan(), base = doc(live('related'));
  // The two companion titles compete with both an existing reader ID and a later, still-hidden owner.
  input.decisions[1].legacyId = input.legacyBoard[1].id = 'related-2';
  const snapshot = M.clone(input);
  const { plan: next, ops } = prepareInventory(input, base);
  assert.deepEqual(input, snapshot);
  const rows = orderedRows(next);
  assert.deepEqual(rows.map(r => r.id), ['src-a', 'part-a', 'part-c', 'src-b', 'part-b', 'src-c']);
  assert.deepEqual(rows.slice(0, 3).map(r => r.order), [1, 2, 3]);
  assert.equal(rows[4].order, 1);
  assert.equal(rows[0].entryId, 'original');
  assert.equal(rows[3].entryId, 'related-2');
  assert.equal(new Set(['related', 'related-2', rows[1].entryId, rows[2].entryId]).size, 4);
  const after = apply(base, ops);
  assert.equal(M.investigation(after, 'related').body, 'Current text');
  assert.equal(M.investigation(after, 'original').body, 'Earlier text');
  assert.deepEqual(M.investigation(after, 'original').links, [{ id: 'paper', label: 'Further reading', kind: 'related' }]);
  assert.equal(M.investigation(after, rows[2].entryId).question, true);
  assert.deepEqual(M.investigation(after, rows[2].entryId).planned, ['short']);
  assert.equal(M.investigation(after, 'related-2'), undefined);
  assert.equal(M.piece(after, 'paper').coreOrder, 1);
  assert.equal(M.piece(after, 'paper').bodyText, 'Published text');
  assert.doesNotMatch(JSON.stringify([ops, M.serialize(after)]), /offsite-|src-[abc]|origin-|Unpublished|editorNote|sourceIds|legacyId/);
});

test('reimport matches generated questions once and preserves their published edits', () => {
  const input=plan(), initial=doc(live('related'));
  const first=prepareInventory(input,initial);
  const published=apply(initial,first.ops);
  const members=first.plan.companions.map(r=>r.entryId);
  assert.deepEqual(members,['other','related-2','related-3']);
  const changed=M.investigation(published,members[1]);
  Object.assign(changed,{body:'New answer',tags:['Edited'],order:12});
  delete changed.question;
  const second=prepareInventory(input,published);
  assert.deepEqual(second.plan.companions.map(r=>r.entryId),members);
  assert.deepEqual(M.diff(published,apply(published,second.ops)),[]);
  const rows=writingRows(second.plan,published);
  assert.deepEqual(rows.filter(r=>r.id.startsWith('entry:')).map(r=>r.id),['entry:related']);
  assert.equal(rows.find(r=>r.id==='part-a').body,'New answer');
  // Once an explicit ID is available it survives even a title change.
  changed.title='Renamed';
  assert.deepEqual(prepareInventory(second.plan,published).plan.companions.map(r=>r.entryId),members);
});

test('a stale plan cannot replace new writing, publish an existing draft or withdraw a newer live entry', () => {
  const input = plan();
  input.decisions[0].preview = OPEN;
  const newer = live('original', { title: 'Revised title', body: 'Newer text', demo: 'https://example.org/show' });
  const base = doc(newer, live('later'));
  const { ops, warnings } = prepareInventory(input, base);
  const result = apply(base, ops);
  assert.equal(M.investigation(result, 'original').title, newer.title);
  assert.equal(M.investigation(result, 'original').body, newer.body);
  assert.equal(M.investigation(result, 'original').demo, newer.demo);
  assert.ok(!M.investigation(result, 'original').question);
  assert.deepEqual(M.investigation(result, 'later'), M.investigation(base, 'later'));
  assert.ok(warnings.length);
  const saved = doc(live('original', { state: 'draft', body: 'Still private' }));
  const prepared = prepareInventory(input, saved);
  assert.ok(!prepared.ops.some(op => op.id === 'original'));
  assert.doesNotMatch(JSON.stringify(M.serialize(apply(saved, prepared.ops))), /Still private/);
});

test('batch revisions reject unknown fields, forged ownership, invalid references and partial updates', () => {
  const state = start(), before = M.clone(state);
  const first = { id: 'part-a', set: { title: 'Change only if the batch succeeds' } };
  for (const bad of [
    first, { id: 'absent', set: {} },
    ...['sourceIds', 'id', 'legacyId', 'entryId', 'shelved', 'state'].map(key => ({ id: 'src-a', set: { [key]: 'forged' } })),
    { id: 'part-c', set: { preview: FULL, body: ' ' } },
    { id: 'part-c', set: { destination: INSIDE, insideId: 'src-c' } },
    { id: 'part-c', set: { section: 'missing' } },
    { id: 'part-c', set: { formats: ['invalid'] } },
    { id: 'src-c', set: { pieceId: 'seed' } },
  ]) {
    assert.throws(() => reviseInventory(state.plan, state.doc, [first, bad]), JSON.stringify(bad));
    assert.deepEqual(state, before);
  }
});

test('editing a companion keeps its stable ID, normalizes tags and publishes no editorial metadata', () => {
  const state = start(), id = view(state, 'part-a').entryId;
  const next = edit(state, 'part-a', {
    title: '  Answer  ', section: other, tags: ['  Notes ', 'NOTES', 'Other'], formats: ['Blog post', 'Demo'],
    body: 'Written here', preview: FULL, editorNote: 'offsite-comment',
  });
  const entry = M.investigation(next.doc, id);
  assert.equal(view(next, 'part-a').entryId, id);
  assert.equal(view(next, 'part-a').editorNote, 'offsite-comment');
  assert.equal(entry.title, 'Answer');
  assert.equal(entry.body, 'Written here');
  assert.equal(entry.section, other);
  assert.equal(entry.order, 2);
  assert.ok(!entry.question);
  assert.deepEqual(entry.tags, ['Notes', 'Other']);
  assert.deepEqual(entry.planned, ['post', 'demo']);
  assert.equal(M.investigation(state.doc, id).question, true);
  assert.doesNotMatch(JSON.stringify([next.ops, M.serialize(next.doc)]), /offsite-|sourceIds|editorNote|part-a/);
});

test('a hidden edit survives further revisions and restoration without resurrecting the old reader text', () => {
  const state = start();
  const hidden = edit(state, 'src-a', { preview: HIDDEN, body: 'Private revision', title: 'Hidden title' });
  assert.equal(M.investigation(hidden.doc, 'original').state, 'draft');
  assert.equal(view(hidden, 'src-a').body, 'Private revision');
  const revised = edit(hidden, 'src-a', { editorNote: 'offsite-comment', body: 'Second private revision' });
  assert.equal(view(revised, 'src-a').title, 'Hidden title');
  assert.equal(view(revised, 'src-a').body, 'Second private revision');
  assert.doesNotMatch(JSON.stringify(M.serialize(revised.doc)), /private revision|Hidden title|Earlier text|offsite-comment/);
  const restored = edit(revised, 'src-a', { preview: FULL });
  assert.equal(M.investigation(restored.doc, 'original').body, 'Second private revision');
  assert.equal(M.investigation(restored.doc, 'original').state, 'live');
});

test('showing only the question suppresses the answer and references until explicitly restored', () => {
  const state = start(), question = edit(state, 'src-a', { preview: OPEN });
  const entry = M.investigation(question.doc, 'original');
  assert.equal(entry.question, true);
  assert.equal(entry.body, '');
  assert.deepEqual(entry.links, []);
  assert.doesNotMatch(JSON.stringify([question.ops, M.publicInvestigations(question.doc)]), /Earlier text|Further reading/);
  const restored = edit(question, 'src-a', { preview: FULL });
  assert.equal(M.investigation(restored.doc, 'original').body, 'Earlier text');
  assert.deepEqual(M.investigation(restored.doc, 'original').links, M.investigation(state.doc, 'original').links);
});

test('fresh imports of title-only rows retain the manuscript privately until Full entry', () => {
  const s=start(doc(live('original',{body:'',question:true,links:[]})));
  const row=view(s,'src-a');
  assert.equal(row.preview,OPEN);
  assert.equal(row.body,'Earlier text');
  assert.equal(row.links.length,1);
  const edited=edit(s,'src-a',{body:'Private changes',excerpt:'Private preview',textFormat:'essay'});
  assert.doesNotMatch(JSON.stringify([edited.ops,M.publicInvestigations(edited.doc)]),/Private changes|Private preview|Earlier text|Further reading/);
  const restored=edit(edited,'src-a',{preview:FULL});
  assert.equal(M.investigation(restored.doc,'original').body,'Private changes');
  assert.equal(M.investigation(restored.doc,'original').excerpt,'Private preview');
});

test('title only keeps independent drafts through individual and bulk visibility changes', () => {
  const s=start(), input={...blank(),preview:OPEN,body:'Private manuscript',excerpt:'Preview text',title:'Standalone',textFormat:'post'};
  const save=entrySave(s.plan,s.doc,blank(),input);
  const doc1=apply(s.doc,save.ops);
  assert.doesNotMatch(JSON.stringify([save.ops,M.publicInvestigations(doc1)]),/Private manuscript|Preview text/);
  const row=writingRows(save.plan,doc1).find(r=>r.id===save.id);
  assert.equal(row.body,input.body);
  assert.equal(row.preview,OPEN);
  const full=entrySave(save.plan,doc1,row,{...row,preview:FULL});
  const doc2=apply(doc1,full.ops);
  assert.equal(M.investigation(doc2,save.entryId).textFormat,'post');
  const bulk=batchSave(full.plan,doc2,[{id:save.id,set:{preview:OPEN}},{id:'src-a',set:{preview:OPEN}}]);
  const doc3=apply(doc2,bulk.ops);
  assert.doesNotMatch(JSON.stringify([bulk.ops,M.publicInvestigations(doc3)]),/Private manuscript|Preview text|Earlier text/);
  const rows=writingRows(bulk.plan,doc3);
  assert.equal(rows.find(r=>r.id===save.id).excerpt,'Preview text');
  assert.equal(rows.find(r=>r.id==='src-a').body,'Earlier text');
});

test('a private core decision can change order and tags but cannot replace a published manuscript', () => {
  const next = edit(start(), 'src-c', { title: 'Private heading', body: 'Private notes', tags: ['Updated'], order: 7 });
  assert.deepEqual(next.ops, [{ op: 'update', kind: 'piece', id: 'paper', set: { tags: ['Updated'], coreOrder: 7 } }]);
  assert.equal(M.piece(next.doc, 'paper').bodyText, 'Published text');
  assert.equal(M.piece(next.doc, 'paper').title, 'Published piece');
  assert.doesNotMatch(JSON.stringify(M.serialize(next.doc)), /Private heading|Private notes/);
});

test('moving an answer inside another entry keeps the latest independent edit and never copies it into the parent', () => {
  const state = start();
  state.doc = apply(state.doc, [{ op: 'update', kind: 'investigation', id: 'original', set: { body: 'New reader edit' } }]);
  const next = edit(state, 'src-a', { destination: INSIDE, insideId: 'part-a' });
  assert.equal(view(next, 'src-a').body, 'New reader edit');
  assert.equal(view(next, 'src-a').insideId, 'part-a');
  assert.doesNotMatch(JSON.stringify(M.publicInvestigations(next.doc)), /New reader edit|Earlier text/);
  const again = edit(next, 'src-a', { destination: INV, preview: FULL });
  assert.equal(view(again, 'src-a').insideId, null);
  assert.equal(M.investigation(again.doc, 'original').body, 'New reader edit');
});
