import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../blawg/editor/model.js';
import {prepareInventory, reviseInventory, inventoryView, INV, PREVIEW, FULL, OPEN, HIDDEN} from '../../blawg/editor/inventory-model.js';
import {blank, entrySave, writingRows, batchSave} from '../../blawg/editor/writing.js';
import {privateRemainder, publicDoc} from '../../blawg/editor/private-publish.js';
import {staticFiles} from '../../blawg/editor/static.js';

const section=M.sections[2];
const title={id:'example',title:'Example',section,state:'live',question:true,body:'',order:1,
  planned:['video'],links:[],video:'',demo:''};
const article={body:'Private manuscript',textFormat:'essay',excerpt:'Short preview',
  links:[{id:'paper',label:'Private label',kind:'essay'}],video:'https://youtu.be/12345678901',demo:'https://example.org/demo'};
const base=(...entries)=>M.docFromFiles({pieces:[{id:'paper',title:'Independent piece',state:'live'}],
  bodies:{paper:'Published'},investigations:{intro:'',entries}});
function inventory(){
  const sources=[{id:'source',uuid:'source-number'},{id:'second',uuid:'second-number'}];
  return {meta:{schema:'blawg.editorial/1',private:true,publish:false,coreIds:[]},
    sources,pieceRegister:[],companions:[],legacyBoard:[],
    decisions:sources.map(({id})=>({id,sourceIds:[id],destination:INV,preview:HIDDEN,title:'Example',
      section,formats:['Entry'],tags:[],editorNote:'Private note'}))};
}
function apply(doc,result){
  const next=M.applyOps(doc,result.ops);
  assert.deepEqual(next.results.flatMap(r=>r.errors),[]);
  return next.doc;
}
function safe(doc,id){
  const pub=M.publicInvestigations(doc), row=pub.entries.find(e=>e.id===id);
  assert.equal(row.previewOnly,true);
  assert.equal(row.excerpt,article.excerpt);
  for (const key of ['body','links','video','demo'])assert(!Object.hasOwn(row,key));
  assert.ok(!('question' in row || 'textFormat' in row));
  assert.doesNotMatch(JSON.stringify(pub),/Private|youtu\.be|example\.org/);
}
test('previously hidden owners claim matching title slugs and previews without duplication',()=>{
  const {question,...other}=title;
  const doc=base(title,{...other,id:'example-2',order:2,previewOnly:true,excerpt:article.excerpt});
  const input=inventory();
  Object.assign(input.decisions[1],article);
  const prepared=prepareInventory(input,doc);
  assert.deepEqual(prepared.ops,[]);
  const rows=inventoryView(prepared.plan,doc);
  assert.deepEqual(rows.map(r=>[r.entryId,r.preview]),[['example',OPEN],['example-2',PREVIEW]]);
  assert.equal(rows[1].body,article.body);
  assert.equal(writingRows(prepared.plan,doc).length,3);
});
test('inventory preview limits publication while preserving private updates and restoring Full',()=>{
  const doc=base(title);
  const {plan}=prepareInventory(inventory(),doc);
  const preview=reviseInventory(plan,doc,[{id:'source',set:{...article,preview:PREVIEW}}]);
  assert.doesNotMatch(JSON.stringify(preview.ops),/Private|youtu\.be|example\.org/);
  const limited=apply(doc,preview);
  safe(limited,'example');
  const edited=reviseInventory(preview.plan,limited,[{id:'source',set:{body:'Private revision'}}]);
  const changed=apply(limited,edited);
  assert.deepEqual(M.diff(limited,changed),[]);
  const restored=reviseInventory(edited.plan,changed,[{id:'source',set:{preview:FULL}}]);
  const full=apply(changed,restored);
  const e=M.investigation(full,'example');
  assert.equal(e.body,'Private revision');
  assert.equal(e.video,article.video);
  assert.equal(e.textFormat,article.textFormat);
  assert.deepEqual(e.links,article.links);
  assert.equal(e.previewOnly,undefined);
  for (const [published,local] of [[changed,full],[full,changed],[doc,limited],[limited,doc]]) {
    const replay=apply(published,{ops:privateRemainder(published,local)});
    assert.deepEqual(M.diff(local,replay),[]);
  }
  assert.ok(publicDoc(doc,limited).investigations.entries[0].previewOnly);
});
test('standalone previews survive title, preview, hidden and full visibility switches',()=>{
  const doc=base(), plan=inventory();
  let state=entrySave(plan,doc,blank(),{...blank(),title:'Standalone',...article,preview:PREVIEW});
  let current=apply(doc,state);
  safe(current,'standalone');
  for(const preview of [OPEN,PREVIEW,HIDDEN,PREVIEW,FULL]){
    state=batchSave(state.plan,current,[{id:'entry:standalone',set:{preview}}]);
    current=apply(current,state);
    const owned=writingRows(state.plan,current).find(r=>r.id==='entry:standalone');
    assert.equal(owned.preview,preview);
    assert.equal(owned.body,article.body);
    assert.equal(owned.demo,article.demo);
    assert.equal(owned.excerpt,article.excerpt);
    if(preview===PREVIEW)safe(current,'standalone');
    if(preview===OPEN)assert.equal(M.publicInvestigations(current).entries[0].excerpt,undefined);
    if(preview===HIDDEN)assert.equal(M.publicInvestigations(current).entries.length,0);
    if(preview===FULL)assert.equal(M.publicInvestigations(current).entries[0].body,article.body);
  }
});
test('preview-only payloads reject conflicting content and render only the excerpt without Read',()=>{
  const {question,...row}=title;
  const valid={...row,previewOnly:true,excerpt:'Public excerpt'};
  for(const fields of [{body:article.body},{excerpt:' '},{question:true},{links:article.links},
    {video:article.video},{demo:article.demo},{textFormat:'essay'},{previewOnly:'yes'}]){
    assert.throws(()=>M.publicInvestigations(base({...valid,...fields})));
  }
  const ser=M.serialize(base(valid));
  const pages=staticFiles(ser,s=>'<p>'+s+'</p>','<!--plain:start--><!--plain:end-->');
  for(const name of ['blawg/index.html','blawg/read/investigations.html']){
    assert.match(pages[name],/Public excerpt/);
    assert.doesNotMatch(pages[name],/read\/investigations\.html#example|Private manuscript|Private label/);
  }
});
