// One searchable catalogue. The private decision and the published or draft
// manuscript stay independent, with stable IDs. Only native ops reach serialization.
import * as M from './model.js';
import { INV,CORE,HIDDEN,OPEN,PREVIEW,FULL,INSIDE,allRows,inventoryView,validatePlan,entryMode,
  reviseInventory,shown,siblings,positioningOps } from './inventory-model.js';

export const LIVE='Keep live';
export const newItem='new:';
export const pieceKey=id=>'piece:'+id;
export const entryKey=id=>'entry:'+id;
export const pieceFormats=['Essay','Blog post','Collection','Case study','Note','Video essay','Demonstration',
  ...M.TYPES.filter(t=>!['Essay','Blog post','Collection','Case study','Note','Video essay','Demonstration'].includes(t))];
// A writing type and its media assignments can coexist. Neither changes visibility.
export const mediaFormats=['Video essay','Demo','Reel / Short'];
export function writingType(row) {
  if(row.textFormat==='essay'||row.textFormat==='post')return row.textFormat;
  if(row.formats.includes('Essay'))return 'essay';
  if(row.formats.includes('Blog post'))return 'post';
  return row.destination===CORE&&!row.formats.includes('Note')?'post':'entry';
}
export function withWritingType(formats,type) {
  const retained=formats.filter(f=>!['Essay','Blog post','Entry'].includes(f));
  return ['Entry',...type==='essay'?['Essay']:type==='post'?['Blog post']:[],...retained];
}
export function writingFormats(row) {
  const labels={entry:'Entry',essay:'Essay',post:'Post'};
  if(row.destination===CORE && row.pieceId) {
    if(row.formats.includes('Demonstration'))return ['Demo'];
    if(row.formats.includes('Video essay'))return ['Video essay'];
    return [labels[writingType(row)]];
  }
  const full=row.preview===FULL;
  const assigned=new Set();
  if(full && row.body)assigned.add(labels[row.textFormat]||'Entry');
  if(row.formats.includes('Essay'))assigned.add('Essay');
  if(row.formats.includes('Blog post'))assigned.add('Post');
  for(const name of mediaFormats) {
    const attached=full && (name==='Video essay'&&row.video || name==='Demo'&&row.demo);
    if(attached||row.formats.includes(name))assigned.add(name);
  }
  return assigned.size?[...assigned]:['Entry'];
}
const plans={Essay:'essay','Blog post':'post',Demo:'demo','Video essay':'video','Reel / Short':'short'};
export const blank=()=>({id:newItem,title:'',destination:INV,section:M.sections[0],preview:HIDDEN,body:'',video:'',demo:'',formats:['Entry'],tags:[],links:[],sourceIds:[]});
export function asPiece(doc,p) {
  return {...blank(),id:pieceKey(p.id),pieceId:p.id,title:p.title,body:p.bodyText,desc:p.desc,corePreview:p.corePreview,img:p.img,
    destination:CORE,section:null,formats:[p.type||'Blog post'],tags:p.tags||[],order:p.coreOrder,
    preview:M.isPieceVisible(doc,p)?LIVE:HIDDEN,pieceState:p.state};
}
// Unlike source-owned entries, standalone rows have no inventory record
// to hold the author's text while their public row is a title or preview.
function manuscript(row) {
  return {body:row.body||'',excerpt:row.excerpt||'',textFormat:row.textFormat||'entry',
    links:M.clone(row.links||[]),video:row.video||'',demo:row.demo||''};
}
function privateText(plan,e) {
  if(!(e.question || e.previewOnly) || !Object.hasOwn(plan.entryDrafts||{},e.id))return {};
  const draft=manuscript(plan.entryDrafts[e.id]);
  if(e.previewOnly)draft.excerpt=e.excerpt;
  return draft;
}
function entryContent(draft,mode) {
  const question=mode===OPEN, previewOnly=mode===PREVIEW;
  if(previewOnly)requireThat(draft.excerpt.trim(),'Write an entry preview or choose Title only.');
  return {question,previewOnly,...(question||previewOnly?manuscript({}):draft),excerpt:question?'':draft.excerpt};
}
function setDraft(plan,id,value) {
  if(!value && !Object.hasOwn(plan.entryDrafts||{},id))return plan;
  const entryDrafts={...plan.entryDrafts};
  if(value)entryDrafts[id]=manuscript(value);
  else delete entryDrafts[id];
  return {...plan,entryDrafts};
}
export function writingRows(plan,doc) {
  const rows=inventoryView(plan,doc);
  const mapped=new Set(rows.map(r=>r.entryId).filter(Boolean));
  for(const row of rows) {
    if(row.destination===CORE && row.id===plan.meta.introSourceId)row.body=M.siteText(doc.site,'intro');
    if(row.destination===CORE&&row.pieceId) {
      const p=M.piece(doc,row.pieceId);
      if(p) {
        const copy=asPiece(doc,p);
        Object.assign(row,{title:copy.title,tags:copy.tags,order:copy.order,desc:p.desc,corePreview:p.corePreview,formats:copy.formats});
      }
    }
  }
  const pieces=doc.pieces.map(p=>asPiece(doc,p));
  const extra=doc.investigations.entries.filter(e=>!mapped.has(e.id)).map(e=>({
    ...blank(),...M.clone(e),...privateText(plan,e),id:entryKey(e.id),entryId:e.id,
    preview:entryMode(e),
    formats:['Entry',...Object.keys(plans).filter(k=>e.planned.includes(plans[k]))]
  }));
  return [...rows,...pieces,...extra];
}
function requireThat(ok,message) { if(!ok)throw Error(message); }
function rankOps(doc,kind,id,value,section) {
  const rows=siblings(doc,kind,section);
  const without=rows.filter(x=>x.id!==id);
  const position=Number(value)||without.length+1;
  requireThat(Number.isSafeInteger(position)&&position>=1&&position<=without.length+1,
    'Choose a position between 1 and '+(without.length+1)+'.');
  return {position,ops:positioningOps(doc,kind,id,position,section)};
}
// A Core save makes or edits a real piece. An existing entry can point to it
// without its own text ever being overwritten by the longer work.
export function coreSave(plan,doc,row,input) {
  const next=M.clone(plan), source=allRows(next).find(r=>r.id===row.id);
  const existing=input.pieceId?M.piece(doc,input.pieceId):null;
  requireThat(!input.pieceId||existing,'This piece is unavailable. Reload the editor.');
  const title=input.title.trim(), show=input.preview===LIVE;
  requireThat(title,'Give the piece a title.');
  requireThat(!show||existing?.locked||input.body.trim(),'Write the full piece before showing it in Core Collections.');
  const duplicate=doc.pieces.find(p=>p.id!==existing?.id&&M.norm(p.title)===M.norm(title));
  requireThat(!duplicate,'A piece with this title already exists. Choose it under Manuscript or give this one another title.');
  const tags=M.normalizeTags(input.tags);
  const id=existing?.id||M.uniquePieceId(doc,title);
  const current=existing&&M.isPieceVisible(doc,existing);
  const type=input.type||null;
  const set={title,tags,type,img:input.img||null,
    state:show?'live':existing?.state==='seed'&&!input.body.trim()?'seed':'draft'};
  // Missing inherits the existing introduction. An explicit empty string uses the opening paragraphs.
  if(input.corePreview!==undefined&&input.corePreview!==(existing?.corePreview??existing?.desc??''))set.corePreview=input.corePreview;
  if(!existing?.locked)set.body=input.body;
  if(show&&existing?.group&&doc.groups.find(g=>g.id===existing.group)?.hidden)set.group=null;
  const ops=[];
  if(show) {
    const rank=rankOps(doc,'piece',id,input.order);
    set.coreOrder=rank.position; ops.push(...rank.ops);
  } else if(current) {
    M.corePieces(doc).filter(p=>p.id!==id).forEach((p,i)=>{
      if(p.coreOrder!==i+1)ops.push({op:'update',kind:'piece',id:p.id,set:{coreOrder:i+1}});
    });
  }
  if(existing) {
    for(const k of Object.keys(set))if(M.eq(set[k],k==='body'?existing.bodyText:existing[k]))delete set[k];
  } else requireThat(input.body.trim(),'Write the manuscript before creating a piece. You can keep a title alone in the private list.');
  if(Object.keys(set).length)ops.unshift({op:existing?'update':'create',kind:'piece',id,set});
  if('body' in set||'corePreview' in set)ops.push(...M.linkOps(doc,id,[input.body,input.corePreview].join('\n\n')));
  if(source) {
    source.pieceId=id;
    source.editorNote=input.editorNote??source.editorNote;
    const keepEntry=shown(row)||allRows(next).some(v=>v.destination===INSIDE&&v.insideId===row.id);
    if(!keepEntry) {
      Object.assign(source,{destination:CORE,preview:show?LIVE:HIDDEN,insideId:null,tags,title,
        formats:[['Blog post','Essay','Collection','Video essay'].includes(type)?type:type==='Demonstration'?'Demo':'Blog post']});
    }
  }
  const owner=row.entryId&&M.investigation(doc,row.entryId);
  if(input.link && owner && !owner.question && !owner.previewOnly && !owner.links.some(l=>l.id===id)) {
    const kind=type==='Essay'?'essay':type==='Blog post'?'post':'related';
    ops.push({kind:'investigation',op:'update',id:owner.id,set:{links:[...owner.links,{id,label:title,kind}]}});
  }
  for(const linked of allRows(next)){
    if(linked.destination===CORE && linked.pieceId===id) {
      linked.preview=show?LIVE:HIDDEN;
      linked.tags=tags;
    }
  }
  return {plan:validatePlan(next),ops,id:pieceKey(id),pieceId:id};
}

export function entrySave(plan,doc,row,set) {
  const source=allRows(plan).find(r=>r.id===row.id);
  if(source) {
    const changes=[{id:row.id,set}];
    if(row.destination===INV && set.destination!==INV) {
      for(const r of allRows(plan))if(r.destination===INSIDE&&r.insideId===row.id)changes.push({id:r.id,set:{destination:'Private'}});
    }
    const next=reviseInventory(plan,doc,changes);
    const changed=allRows(next.plan).find(x=>x.id===row.id);
    if(row.id===plan.meta.introSourceId && set.destination===CORE && set.body!==M.siteText(doc.site,'intro')) {
      next.ops.push({op:'update',kind:'site',set:{intro:set.body}});
    }
    if(shown(changed)&&set.order)next.ops.push(...rankOps(doc,'investigation',changed.entryId,set.order,changed.section).ops);
    return {...next,id:row.id,entryId:changed.entryId};
  }
  requireThat(set.destination===INV,'Choose Entries or Core Collections.');
  const existing=row.entryId&&M.investigation(doc,row.entryId);
  const title=set.title.trim();
  requireThat(title,'Give the entry a title.');
  const base=M.slug(title)||'entry';
  const reserved=new Set([...allRows(plan).map(r=>r.entryId),...doc.investigations.entries.map(e=>e.id)]);
  let id=existing?.id||base;
  if(!existing) for(let i=2;reserved.has(id);i++)id=base+'-'+i;
  const limited=set.preview===OPEN||set.preview===PREVIEW, live=set.preview!==HIDDEN;
  const rank=rankOps(doc,'investigation',id,live?set.order:null,set.section);
  const draft=manuscript({...row,...set});
  const fields={title,section:set.section,order:rank.position,state:live?'live':'draft',
    tags:M.normalizeTags(set.tags),planned:set.formats.filter(f=>plans[f]).map(f=>plans[f]),
    ...entryContent(draft,set.preview)};
  const ops=[{op:existing?'update':'create',kind:'investigation',id,set:fields},...(live?rank.ops:[])];
  return {plan:setDraft(plan,id,limited?draft:null),ops,entryId:id,id:entryKey(id)};
}

export function batchSave(plan,doc,changes) {
  const originals=new Set(allRows(plan).map(r=>r.id));
  const sourceChanges=changes.filter(c=>originals.has(c.id));
  const result=reviseInventory(plan,doc,sourceChanges);
  for(const {id,set} of changes) {
    if(originals.has(id))continue;
    const [prefix,key]=id.split(':');
    const patch={...set};
    if(patch.tags)patch.tags=M.normalizeTags(patch.tags);
    if(prefix==='piece') {
      requireThat(M.piece(doc,key)&&Object.keys(patch).every(k=>k==='tags'),'Use the individual piece to change visibility.');
      result.ops.push({op:'update',kind:'piece',id:key,set:patch});
    } else {
      requireThat(prefix==='entry'&&M.investigation(doc,key),'Unknown entry.');
      const current=M.investigation(doc,key);
      if('preview' in patch || Object.keys(manuscript({})).some(k=>k in patch)){
        const mode=patch.preview??entryMode(current);
        requireThat([HIDDEN,OPEN,PREVIEW,FULL].includes(mode),'Unknown entry visibility.');
        const draft=manuscript({...current,...privateText(result.plan,current),...patch});
        patch.state=mode===HIDDEN?'draft':'live';
        Object.assign(patch,entryContent(draft,mode));
        result.plan=setDraft(result.plan,key,(mode===OPEN||mode===PREVIEW)?draft:null);
        delete patch.preview;
      }
      result.ops.push({op:'update',kind:'investigation',id:key,set:patch});
    }
  }
  return result;
}
