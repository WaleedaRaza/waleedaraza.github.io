import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import {prepareInventory, INV, CORE, HIDDEN, OPEN, PREVIEW, FULL} from '../../blawg/editor/inventory-model.js';
import {writingRows, writingFormats} from '../../blawg/editor/writing.js';
import {prepareImport, exportTemplate} from '../../blawg/editor/writing-import.js';

const section=M.sections[1];
function fixture(){
  const doc=M.docFromFiles({pieces:[{id:'sample',title:'Sample',state:'seed'}],
    bodies:{},investigations:{intro:'',entries:[]}});
  const sources=['a1','a2','a3','a4'].map(id=>({id,uuid:'secret-'+id}));
  const decisions=sources.map(({id},i)=>({id,sourceIds:[id],title:'Story '+i,formats:['Entry'],section,
    destination:i===3?'Private':INV,preview:HIDDEN,tags:[],editorNote:'secret-note'}));
  const {plan}=prepareInventory({meta:{schema:'blawg.editorial/1',private:true,publish:false,coreIds:[]},
    sources,decisions,legacyBoard:[],companions:[],pieceRegister:[]},doc);
  return {plan,doc};
}
function save({plan,doc},input){
  const result=prepareImport(plan,doc,input);
  const next=M.applyOps(doc,result.ops);
  assert.deepEqual(next.results.flatMap(r=>r.errors),[]);
  return {plan:result.plan,doc:next.doc};
}
test('template exports only stable IDs and titles and ignores untouched records',()=>{
  const start=fixture();
  const file=exportTemplate(writingRows(start.plan,start.doc));
  assert.equal(file.items.length,5);
  assert.deepEqual(file.items[0],{id:'a1',title:'Story 0'});
  assert.doesNotMatch(JSON.stringify(file),/secret/);
  assert.throws(()=>prepareImport(start.plan,start.doc,file),/No changes/);
  Object.assign(file.items[0],{body:'A draft',visibility:'title'});
  assert.equal(prepareImport(start.plan,start.doc,file).summary.length,1);
});
test('media formats and subject tags remain independent on existing entries and new private writing',()=>{
  const start=save(fixture(),[
    {id:'a1',body:'Unreleased writing',visibility:'title',type:'Video essay',tags:['Poker']},
    {id:'a2',type:'Essay',formats:['Demo'],visibility:'title'},
    {title:'Third',type:'Post',formats:['Reel / Short'],visibility:'title'}
  ]);
  const rows=state=>new Map(writingRows(state.plan,state.doc).map(r=>[r.id,r]));
  assert.deepEqual(writingFormats(rows(start).get('a1')),['Video essay']);
  assert.deepEqual(writingFormats(rows(start).get('entry:third')),['Post','Reel / Short']);
  const edited=save(start,[{id:'a1',type:'Post'},{id:'a2',type:'Video essay'}]);
  assert.deepEqual(writingFormats(rows(edited).get('a1')),['Post','Video essay']);
  assert.deepEqual(writingFormats(rows(edited).get('a2')),['Essay','Video essay','Demo']);
  const cleared=save(edited,[{id:'a1',formats:[]},{id:'a2',formats:['Demo']}]);
  assert.deepEqual(writingFormats(rows(cleared).get('a1')),['Post']);
  assert.deepEqual(writingFormats(rows(cleared).get('a2')),['Essay','Demo']);
  assert.deepEqual(rows(cleared).get('a1').tags,['Poker']);
  assert.equal(rows(cleared).get('a1').body,'Unreleased writing');
  assert.doesNotMatch(JSON.stringify(M.publicInvestigations(cleared.doc)),/Unreleased writing/);
});
test('clearing plans does not remove playable media from full entries or expose private attachments',()=>{
  const video='https://youtu.be/12345678901';
  const first=save(fixture(),[{id:'a1',type:'Post',body:'Text',video,visibility:'full'},
    {id:'a2',type:'Post',body:'Hidden',video,visibility:'title'}]);
  const edited=save(first,[{id:'a1',formats:[]},{id:'a2',formats:[]}]);
  const rows=writingRows(edited.plan,edited.doc);
  assert.deepEqual(writingFormats(rows.find(r=>r.id==='a1')),['Post','Video essay']);
  assert.deepEqual(writingFormats(rows.find(r=>r.id==='a2')),['Post']);
});
test('mixed JSON applies explicit visibility, order, text, media and labels without leaking drafts',()=>{
  const initial=save(fixture(),[
    {id:'a1',body:'secret-draft',preview:'secret-excerpt',visibility:'title',formats:['Video essay'],tags:['about']},
    {id:'a2',body:'secret-body',preview:'Custom *excerpt*',visibility:'preview',order:1},
    {id:'a3',body:'Available',type:'Essay',visibility:'full',video:'https://youtu.be/12345678901'},
    {id:'a4',body:'secret-private',visibility:'hidden'},
    {title:'New story',body:'secret-new',visibility:'title',preview:'secret-new-preview'},
    {title:'Another story',body:'secret-extra'}
  ]);
  const visible=M.publicInvestigations(initial.doc);
  assert.equal(visible.entries.length,4);
  assert.doesNotMatch(JSON.stringify(visible),/secret/);
  assert.match(JSON.stringify(visible),/Available/);
  const list=writingRows(initial.plan,initial.doc);
  const a1=list.find(r=>r.id==='a1'),a2=list.find(r=>r.id==='a2');
  assert.equal(a1.preview,OPEN);
  assert.deepEqual(a1.formats,['Entry','Video essay']);
  assert.deepEqual(a1.tags,['about']);
  assert.equal(a2.preview,PREVIEW);
  assert.equal(a2.excerpt,'Custom *excerpt*');
  assert.equal(a2.order,1);
  assert.equal(a2.body,'secret-body');
  assert.equal(list.find(r=>r.id==='a3').preview,FULL);
  const updated=save(initial,{items:[
    {id:a1.entryId,visibility:'hidden'},
    {id:'a2',visibility:'full'},
    {id:'a4',visibility:'title'},
    {id:'entry:new-story',visibility:'full'}
  ]});
  const publicText=JSON.stringify(M.publicInvestigations(updated.doc));
  assert.match(publicText,/secret-body/);
  assert.match(publicText,/secret-new/);
  assert.doesNotMatch(publicText,/secret-private|secret-draft|secret-extra|Story 0/);
});
test('Core uses the selected seed, accepts a custom preview, and places it before a new piece',()=>{
  const next=save(fixture(),[
    {id:'piece:sample',destination:'core',body:'Body',type:'Essay',preview:'Custom',visibility:'full',order:1},
    {title:'Other piece',destination:'core',body:'Other',visibility:'full',order:2}
  ]);
  assert.equal(next.doc.pieces.length,2);
  assert.deepEqual(M.corePieces(next.doc).map(p=>p.id),['sample','other-piece']);
  assert.equal(M.piece(next.doc,'sample').corePreview,'Custom');
});
test('a file can expose an unplaced Core idea as a title without creating an empty piece',()=>{
  const start=fixture();
  start.plan.decisions[3].destination=CORE;
  const retained=save(start,[{id:'a4',visibility:'hidden',title:'Renamed private idea'}]);
  assert.equal(retained.plan.decisions[3].title,'Renamed private idea');
  const next=save(retained,[{id:'a4',visibility:'title',body:'Keep private'}]);
  assert.equal(next.doc.pieces.length,1);
  const visible=M.publicInvestigations(next.doc);
  assert.equal(visible.entries[0].title,'Renamed private idea');
  assert(!('body' in visible.entries[0]));
  assert.equal(next.plan.decisions[3].body,'Keep private');
});
test('section moves, ranks, private Markdown and tag edits survive repeated visibility changes',()=>{
  const body='## First heading\n\n- A private bullet\n- Second bullet\n',append='### Another heading\n\nA private observation.';
  const initial=save(fixture(),[
    {id:'a1',type:'Essay',visibility:'title',tags:['Code','Old'],body},
    {id:'a2',type:'Post',visibility:'full',body:'Formerly visible'},
    {id:'a3',visibility:'hidden',body:'Private note'},
    {title:'A new draft',body:'Never released'}
  ]);
  const target=M.sections[4];
  const edits={items:[
    {id:'a1',section:target,order:3,formats:['Video essay'],append,addTags:['Math','math'],removeTags:['OLD'],
      visibility:'preview',preview:'A *short* preview.\n\nSecond paragraph.'},
    {id:'a2',visibility:'hidden',section:target,tags:[]},
    {id:'a3',section:target,order:1,visibility:'title'},
    {title:'Published today',section:target,order:2,visibility:'full',body:'Available now'}
  ]};
  const input=JSON.stringify(edits), updated=save(initial,JSON.parse(input));
  const reader=M.publicInvestigations(updated.doc).entries.sort((a,b)=>a.order-b.order);
  assert.deepEqual(reader.map(e=>[e.section,e.order,e.title]),[
    [target,1,'Story 2'],[target,2,'Published today'],[target,3,'Story 0']
  ]);
  assert.equal(reader[2].previewOnly,true);
  assert.equal(reader[2].excerpt,edits.items[0].preview);
  assert.deepEqual(reader[2].tags,['Code','Math']);
  assert.deepEqual(reader[2].planned,['essay','video']);
  assert.doesNotMatch(JSON.stringify(reader),/private|Formerly visible|A new draft|Never released/i);
  const restored=save(updated,[
    {id:'a1',visibility:'full'},{id:'a2',visibility:'preview',preview:'Visible excerpt'},
    {id:'a3',visibility:'full'},{id:'entry:a-new-draft',visibility:'title',addTags:['New']}
  ]);
  const rows=writingRows(restored.plan,restored.doc);
  assert.equal(rows.find(r=>r.id==='a1').body,body.trimEnd()+'\n\n'+append);
  assert.equal(rows.find(r=>r.id==='a2').body,'Formerly visible');
  assert.equal(rows.find(r=>r.id==='a2').section,target);
  assert.equal(rows.find(r=>r.id==='a3').body,'Private note');
  assert.equal(rows.find(r=>r.id==='entry:a-new-draft').body,'Never released');
  const text=JSON.stringify(M.publicInvestigations(restored.doc));
  assert.match(text,/A private bullet/);
  assert.match(text,/A private observation/);
  assert.doesNotMatch(text,/Formerly visible|Never released/);
});
test('append and tag deltas work on Core and standalone drafts without changing publication',()=>{
  const first=save(fixture(),[
    {id:'piece:sample',body:'Core draft',tags:['Ancient','Topic']},
    {title:'Standalone',visibility:'preview',preview:'Public excerpt',body:'Private text',tags:['Topic']}
  ]);
  const changed=save(first,[
    {id:'piece:sample',append:'More about it.',addTags:['New'],removeTags:['ancient']},
    {id:'entry:standalone',append:'Another thought.',removeTags:['TOPIC']}
  ]);
  const core=M.piece(changed.doc,'sample');
  assert.equal(core.state,'draft');
  assert.deepEqual(core.tags,['Topic','New']);
  assert.equal(core.bodyText,'Core draft\n\nMore about it.');
  const row=writingRows(changed.plan,changed.doc).find(r=>r.id==='entry:standalone');
  assert.equal(row.preview,PREVIEW);
  assert.equal(row.body,'Private text\n\nAnother thought.');
  assert.deepEqual(row.tags,[]);
  assert.doesNotMatch(JSON.stringify(M.publicInvestigations(changed.doc)),/Private text|Another thought/);
});
test('import review separates edited private fields from newly approved writing',()=>{
  const start=save(fixture(),[{id:'a1',body:'Held back',preview:'Teaser',visibility:'title'}]);
  const changes=prepareImport(start.plan,start.doc,[{id:'a1',visibility:'preview',body:'Private revision',addTags:['Music']}]);
  const fields=changes.review.find(r=>r.id==='a1').fields;
  const find=key=>fields.find(f=>f.key===key);
  assert.equal(find('body').from,'Held back');
  assert.equal(find('body').to,'Private revision');
  assert.equal(find('body').status,'Private');
  assert.equal(find('excerpt').status,'Newly public');
  assert.equal(find('excerpt').to,'Teaser');
  assert.equal(find('tags').status,'Newly public');
  const core=prepareImport(start.plan,start.doc,[{id:'piece:sample',visibility:'full',body:'Longer text',type:'Essay'}]);
  assert.equal(core.review.find(r=>r.id==='piece:sample').fields.find(f=>f.key==='body').status,'Newly public');
});
test('retrying an append is rejected atomically even after a subsequent paragraph',()=>{
  const first=[{id:'a1',append:'One\r\n\r\nTwo',visibility:'title'},{id:'piece:sample',append:'Passage'}];
  const start=save(save(fixture(),first),[{id:'a1',append:'Next'}]);
  const before=JSON.stringify(start);
  assert.throws(()=>prepareImport(start.plan,start.doc,[{id:'a2',visibility:'title'},{id:'a1',append:'One\n\nTwo'}]),/already present/);
  assert.throws(()=>prepareImport(start.plan,start.doc,[first[1]]),/already present/);
  assert.equal(JSON.stringify(start),before);
});
test('rejecting any JSON change leaves both inputs untouched',()=>{
  const {plan,doc}=fixture(),before=JSON.stringify({plan,doc});
  for(const fragment of [
    {id:'unknown'}, {id:'a1',title:'Again'}, {id:'a3',visibility:'preview'}, {id:'a3',visibility:'full'},
    {id:'a3',editorNote:'Private'}, {id:'a2',visibility:'title',order:1}, {id:'a2',formats:['Unknown']},
    {id:'a2',links:['unknown']}, {id:'a3',visibility:'show'}, {id:'a4',order:0},
    {id:'a2',body:'Old',append:'New'},{id:'a2',tags:[],removeTags:['Old']},
    {id:'a3',append:' '},{id:'a4',addTags:['a'],removeTags:['A']},
    {id:'a3',addTags:'tag'},{id:'a4',section:'Incorrect section'}
  ]){
    assert.throws(()=>prepareImport(plan,doc,[{id:'a1',visibility:'title',order:1},fragment]));
  }
  assert.throws(()=>prepareImport(plan,doc,plan));
  assert.equal(JSON.stringify({plan,doc}),before);
});
