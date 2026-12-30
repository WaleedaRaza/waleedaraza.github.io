import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import * as M from '../../blawg/editor/model.js';
import { openWriting, saveWriting, privateBackup, publication } from '../../blawg/editor/hosted.js';
import { clearPrivate } from '../../blawg/editor/private-store.js';
import { writingRows, entrySave } from '../../blawg/editor/writing.js';
import { FULL, HIDDEN, INV, OPEN } from '../../blawg/editor/inventory-model.js';

const require=createRequire(import.meta.url);
try { globalThis.indexedDB=require('fake-indexeddb').indexedDB; }
catch(e) { if(e.code!=='MODULE_NOT_FOUND')throw e; }
globalThis.crypto??=webcrypto;
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null},configurable:true});
const opts={skip:!globalThis.indexedDB && 'Install fake-indexeddb for the encrypted editor tests'};
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const section=M.sections[0];
const old={id:'first',title:'A sample',section,body:'Latest text',order:1,state:'live',
  links:[{id:'paper',label:'Reference',kind:'post'}],planned:['essay','video'],tags:['Music'],
  video:'https://youtu.be/12345678901',demo:'https://example.org/demo'};
const inventory=()=>({
  meta:{schema:'blawg.editorial/1',private:true,publish:false,coreIds:['paper']},
  sources:[{id:'source',uuid:'private-id'}],pieceRegister:[],companions:[],
  legacyBoard:[{id:'first',markdown:'Earlier wording',linkLabels:[['paper','Reference']]}],
  decisions:[{id:'source',sourceIds:['source'],title:'A sample',legacyId:'first',destination:INV,
    preview:FULL,section,tags:['Music'],formats:['Entry','Essay'],editorNote:'My note'}],
});
function session(key,entries=[],head='new',intro='Hello') {
  const snap={branch:'main',head,files:[],shas:{'blawg/data/investigations.json':head},
    json:{pieces:[{id:'paper',state:'live',title:'Paper'}],site:{intro},
      investigations:{intro:'Read here',entries}},bodies:{paper:'Text'}};
  return {key,secret:{owner:'test',repo:'writing'},snap,ops:[],files:{},
    base:M.docFromFiles({...snap.json,bodies:snap.bodies})};
}
function work(s) {
  const draft=M.applyOps(s.base,s.ops,s.files);
  assert.equal(draft.errorCount,0);
  return draft.doc;
}
async function save(s,ops,plan=s.review.plan) {
  s.ops.push(...ops);
  s.review=await saveWriting(s,plan,s.ops,s.files);
}
function find(s) {
  return writingRows(s.review.plan,work(s)).find(row=>row.id==='source');
}

test('former seed manuscripts survive a public cleanup in encrypted sessions and backups',opts,async()=>{
  await clearPrivate();
  const k=await key(), original=session(k,[],'old');
  original.snap.json.pieces.push({id:'idea',title:'Seed',state:'seed'});
  original.snap.bodies.idea='Private text';
  original.snap.bodies.paper='Text [mention](piece:idea)';
  original.base=M.docFromFiles({...original.snap.json,bodies:original.snap.bodies});
  await openWriting(original,inventory());
  await save(original,[{kind:'piece',op:'update',id:'idea',set:{body:'Later manuscript'}}]);
  const backup=privateBackup(original);
  for(const input of [undefined,backup]){
    if(input)await clearPrivate();
    const fresh=session(k);
    fresh.snap.bodies.paper='Text mention';
    fresh.base=M.docFromFiles({...fresh.snap.json,bodies:fresh.snap.bodies});
    await openWriting(fresh,input);
    assert.equal(M.piece(work(fresh),'idea').bodyText,'Later manuscript');
    assert.equal(M.piece(work(fresh),'paper').bodyText,'Text [mention](piece:idea)');
    assert.deepEqual((await publication(fresh,work(fresh),fresh.snap)).entries,[]);
  }
});
test('inventory register can recover a missing private title without replacing public writing',opts,async()=>{
  await clearPrivate();
  const s=session(await key()),input=inventory();
  input.pieceRegister=[{pieceId:'idea',title:'Seed',state:'seed'},{pieceId:'paper',title:'Stale',state:'live'}];
  await openWriting(s,input);
  assert.equal(M.piece(work(s),'idea').title,'Seed');
  assert.equal(M.piece(work(s),'paper').title,'Paper');
  assert.deepEqual((await publication(s,work(s),s.snap)).entries,[]);
});
test('fresh private import after clearing Entries retains copy without authorizing publication',opts,async()=>{
  await clearPrivate();
  const s=session(await key());
  await openWriting(s,inventory());
  assert.equal(s.review.plan.decisions[0].preview,HIDDEN);
  const row=find(s);
  assert.equal(row.body,'Earlier wording');
  assert.equal(row.links[0].id,'paper');
  assert.equal(row.editorNote,'My note');
  assert.equal(row.preview,HIDDEN);
  const result=entrySave(s.review.plan,work(s),row,{body:'New private text'});
  await save(s,result.ops,result.plan);
  assert.equal(find(s).body,'New private text');
  assert.deepEqual((await publication(s,work(s),s.snap)).entries,[]);
});

test('a reset archives the latest versions of existing, edited and pending entries, including standalone work',opts,async()=>{
  await clearPrivate();
  const k=await key();
  const prev=session(k,[old,{...old,id:'unmapped',title:'Outside inventory',order:2}],'before');
  await openWriting(prev,inventory());
  const {id,...fields}=old;
  await save(prev,[
    {kind:'investigation',op:'update',id,set:{append:'Newest paragraph'}},
    {kind:'investigation',op:'create',id:'fresh',set:{...fields,title:'Just written',order:3}},
    {kind:'investigation',op:'create',id:'draft',set:{...fields,title:'Draft',order:4,state:'draft'}},
  ]);
  const backup=privateBackup(prev);
  for(const transfer of [false,true]) {
    if(transfer)await clearPrivate();
    const s=session(k);
    await openWriting(s,transfer?backup:undefined);
    const restored=work(s).investigations;
    assert.equal(restored.entries.length,4);
    assert.ok(restored.entries.every(e=>e.state==='draft'));
    assert.deepEqual(restored.entries[0],{...old,state:'draft',body:'Latest text\n\nNewest paragraph'});
    assert.equal(find(s).preview,HIDDEN);
    assert.equal(find(s).editorNote,'My note');
    assert.deepEqual(find(s).formats,['Entry','Essay','Video essay']);
    await save(s,[{kind:'site',op:'update',set:{intro:'Revised introduction'}}]);
    const review=await publication(s,work(s),s.snap);
    assert.deepEqual(review.published.investigations,{intro:'Read here',entries:[]});
    assert.deepEqual(review.entries.map(e=>e.kind),['site']);
    assert.deepEqual(work({...s,base:review.published,ops:review.ops}).investigations,restored);
    const one=entrySave(s.review.plan,work(s),find(s),{preview:FULL,order:1});
    await save(s,one.ops,one.plan);
    // Changing a different file after this decision must not hide the selected entry again.
    const fresh=session(k,[],'unrelated');
    await openWriting(fresh);
    const board=(await publication(fresh,work(fresh),fresh.snap)).published.investigations;
    assert.deepEqual(board.entries.map(e=>e.id),['first']);
    assert.equal(board.entries[0].body,'Latest text\n\nNewest paragraph');
  }
});

test('unrelated conflicts still use the normal comparison with no missing update targets',opts,async()=>{
  await clearPrivate();
  const k=await key(), prev=session(k,[old],'before');
  await openWriting(prev,inventory());
  await save(prev,[{kind:'site',op:'update',set:{intro:'Mine'}},
    {kind:'investigation',op:'update',id:old.id,set:{body:'Keep my private version'}}]);
  const s=session(k,[],'new','Newer text on GitHub');
  await openWriting(s);
  assert.equal(s.conflicts.length,1);
  assert.deepEqual(s.dropped,[]);
  const latest=session(k,[],'new','Newer text on GitHub').base;
  const rb=M.rebase(s.base,latest,s.ops,{[s.conflicts[0].key]:'theirs'});
  assert.deepEqual(rb.dropped,[]);
  const doc=work({...s,base:latest,ops:rb.ops});
  assert.equal(doc.site.intro,'Newer text on GitHub');
  assert.equal(M.investigation(doc,old.id).body,'Keep my private version');
  assert.deepEqual(M.publicInvestigations(doc).entries,[]);
});

const question=e=>({
  id:e.id,title:e.title,section:e.section,order:e.order,state:'live',
  planned:e.planned,tags:e.tags,question:true,body:'',video:'',demo:'',links:[],
});

test('a title-only reset separates prior and pending text from each public question',opts,async()=>{
  await clearPrivate();
  const k=await key(), extra={...old,id:'outside',title:'Standalone',order:2,body:'Outside body'};
  const already=question({...old,id:'asked',title:'Earlier question',order:3});
  const prior=[old,extra,already], titles=prior.map(question);
  const prev=session(k,prior,'before');
  await openWriting(prev,inventory());
  const {id,...fields}=old;
  await save(prev,[
    {kind:'investigation',op:'update',id,set:{append:'Recent edit',excerpt:'My lead',textFormat:'essay'}},
    {kind:'investigation',op:'update',id:already.id,set:{body:'Unpublished answer'}},
    {kind:'investigation',op:'create',id:'new',set:{...fields,title:'New pending item',order:4}},
    {kind:'investigation',op:'create',id:'hidden',set:{...fields,title:'Private item',order:5,state:'draft'}},
  ]);
  const backup=privateBackup(prev);
  for(const transfer of [false,true]) {
    if(transfer)await clearPrivate();
    const s=session(k,titles);
    await openWriting(s,transfer?backup:undefined);
    const row=find(s);
    assert.equal(row.preview,OPEN);
    assert.equal(row.body,'Latest text\n\nRecent edit');
    assert.equal(row.excerpt,'My lead');
    assert.equal(row.textFormat,'essay');
    assert.equal(row.demo,old.demo);
    assert.equal(row.video,old.video);
    assert.deepEqual(row.links,old.links);
    assert.equal(row.editorNote,'My note');
    assert.equal(s.review.plan.entryDrafts.outside.body,extra.body);
    assert.equal(s.review.plan.entryDrafts.asked.body,'Unpublished answer');
    const standalone=writingRows(s.review.plan,work(s)).find(r=>r.entryId==='outside');
    assert.equal(standalone.preview,OPEN);
    assert.equal(standalone.body,extra.body);
    assert.deepEqual(standalone.links,extra.links);
    assert.equal(M.investigation(work(s),'new').state,'draft');
    assert.equal(M.investigation(work(s),'hidden').state,'draft');
    assert.deepEqual((await publication(s,work(s),s.snap)).entries,[]);
    // The title-only editor can keep changing its manuscript without sending it.
    const edit=entrySave(s.review.plan,work(s),row,{body:'I kept writing',preview:OPEN});
    await save(s,edit.ops,edit.plan);
    await save(s,[{kind:'site',op:'update',set:{intro:'Revised introduction'}}]);
    const review=await publication(s,work(s),s.snap);
    assert.deepEqual(review.published.investigations.entries,titles);
    assert.deepEqual(review.entries.map(e=>e.kind),['site']);
    const one=entrySave(s.review.plan,work(s),find(s),{preview:FULL,order:1});
    await save(s,one.ops,one.plan);
    const reopened=session(k,titles,'later');
    await openWriting(reopened);
    const board=(await publication(reopened,work(reopened),reopened.snap)).published.investigations;
    assert.equal(board.entries.filter(e=>!e.question).length,1);
    assert.equal(board.entries[0].body,'I kept writing');
    assert.equal(board.entries[0].excerpt,'My lead');
    assert.equal(board.entries[0].textFormat,'essay');
    assert.deepEqual(board.entries[0].links,old.links);
  }
});

test('title conflict resolution never selects a manuscript for publication',opts,async()=>{
  await clearPrivate();
  const k=await key(), prev=session(k,[old],'before');
  await openWriting(prev,inventory());
  await save(prev,[{kind:'investigation',op:'update',id:old.id,set:{body:'Private text',title:'Mine'}}]);
  const next=[question({...old,title:'New public title'})], s=session(k,next);
  await openWriting(s);
  assert.deepEqual(s.conflicts.map(e=>e.field),['title']);
  assert.deepEqual(s.dropped,[]);
  const latest=session(k,next).base;
  for(const choice of ['mine','theirs']){
    const rb=M.rebase(s.base,latest,s.ops,{[s.conflicts[0].key]:choice});
    const resolved={...s,base:latest,ops:rb.ops};
    assert.equal(find(resolved).body,'Private text');
    assert.equal(find(resolved).preview,OPEN);
    assert(!('body' in M.publicInvestigations(work(resolved)).entries[0]));
  }
});

test('a pending Hidden choice keeps the private edit even when the old native body is stale',opts,async()=>{
  await clearPrivate();
  const k=await key(), prev=session(k,[old],'before');
  await openWriting(prev,inventory());
  const change=entrySave(prev.review.plan,work(prev),find(prev),{
    preview:HIDDEN,body:'An updated private draft',editorNote:'Private note',excerpt:'Draft preview',
  });
  await save(prev,change.ops,change.plan);
  const s=session(k,[question(old)]);
  await openWriting(s);
  const row=find(s);
  assert.equal(row.preview,HIDDEN);
  assert.equal(row.body,'An updated private draft');
  assert.equal(row.excerpt,'Draft preview');
  assert.equal(row.editorNote,'Private note');
  assert.deepEqual(row.links,old.links);
  assert.equal((await publication(s,work(s),s.snap)).published.investigations.entries.length,0);
});
