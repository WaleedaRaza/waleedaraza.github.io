// Writing JSON is an editor input, never a reader file. Only the existing
// allowlisted operations and the separate private plan reach the save path.
import * as M from './model.js';
import {publicDoc} from './private-publish.js';
import {workingDocument} from './investigation-model.js';
import {INV, CORE, OPEN, FULL, PREVIEW, HIDDEN, formats, reviseInventory, siblings, allRows} from './inventory-model.js';
import {LIVE, blank, writingRows, coreSave, entrySave, writingType, withWritingType, mediaFormats} from './writing.js';

const modes = {hidden:HIDDEN,title:OPEN,preview:PREVIEW,full:FULL};
const fields = ['id','title','visibility','destination','preview','body','append','section','formats','type','tags','addTags','removeTags','order','links','video','demo'];
const types = {'Entry':'entry','Essay':'essay','Blog post':'post',Post:'post',entry:'entry',essay:'essay',post:'post'};
const object = value => value && typeof value==='object' && !Array.isArray(value);
const check = (test,message) => { if(!test) throw Error(message); };
const own=(o,k)=>Object.hasOwn(o,k);
function keys(o,allowed) {
  check(object(o),'Expected a JSON object.');
  for(const k of Object.keys(o)) check(allowed.includes(k),'Unknown field "'+k+'".');
}
export function exportTemplate(rows) {
  return {items:rows.map(({id,title})=>({id,title}))};
}

function validate(item) {
  keys(item,fields);
  for(const k of ['title','id','preview','body','append','type','destination','visibility','section','video','demo']){
    if(own(item,k)) check(typeof item[k]==='string',k+' must be text.');
  }
  if(own(item,'title'))check(item.title.trim(),'Title cannot be empty.');
  if(own(item,'id'))check(item.id.trim(),'Enter an existing ID or omit id for a new item.');
  if(own(item,'visibility'))check(own(modes,item.visibility),'Visibility must be hidden, title, preview or full.');
  if(own(item,'destination'))check(['core','entry'].includes(item.destination),'Choose core or entry.');
  if(own(item,'section'))check(M.sections.includes(item.section),'Unknown section.');
  if(own(item,'order'))check(Number.isSafeInteger(item.order)&&item.order>0,'Order must be a positive whole number.');
  if(own(item,'append'))check(!own(item,'body')&&item.append.trim(),'Use body or a nonempty append, never both.');
  for(const k of ['tags','addTags','removeTags']){
    if(own(item,k))check(Array.isArray(item[k])&&item[k].every(t=>typeof t==='string'),k+' must be an array of names.');
  }
  check(!item.tags||(!item.addTags&&!item.removeTags),'Use tags to replace the list or addTags and removeTags to edit it.');
  if(own(item,'formats'))check(Array.isArray(item.formats)&&item.formats.every(f=>f==='Post'||formats.includes(f)),'Unknown format. Use an array of format names.');
  if(item.video)check(M.videoId(item.video),'Use a YouTube video URL.');
  if(item.demo)check(M.validDemo(item.demo),'Use an HTTPS demo URL.');
  if(own(item,'links'))check(Array.isArray(item.links),'Links must be an array of piece IDs or links.');
  check(!workingDocument(JSON.stringify(item)),'Private inventory files and notes cannot be used as writing.');
}
// Resolve edits against the current private manuscript, even when the reader
// only has its title. Neither the template nor the writer needs the old text.
function partialEdits(item,row,piece) {
  const patch={...item};
  if(item.append){
    const text=piece?.bodyText??row.body??'';
    // Append operates on complete paragraphs. Compare normalized boundaries
    // only, without touching the author's Markdown or trailing line breaks.
    const block=s=>'\n\n'+s.replace(/\r\n?/g,'\n').trim()+'\n\n';
    check(!block(text).includes(block(item.append)),'This passage is already present. Remove append before retrying.');
    patch.body=text.trim()?text.replace(/[\r\n]+$/,'')+'\n\n'+item.append:item.append;
  }
  if(item.addTags||item.removeTags){
    const remove=new Set(M.normalizeTags(item.removeTags||[]).map(t=>t.toLowerCase()));
    const add=M.normalizeTags(item.addTags||[]);
    check(!add.some(t=>remove.has(t.toLowerCase())),'A tag cannot be added and removed together.');
    const keep=M.normalizeTags(piece?.tags??row.tags??[]).filter(t=>!remove.has(t.toLowerCase()));
    patch.tags=M.normalizeTags([...keep,...add]);
  }
  return patch;
}
function links(doc,values) {
  const seen=new Set();
  return values.map(value=>{
    const link=typeof value==='string'?{id:value}:value;
    keys(link,['id','label','kind']);
    const p=M.piece(doc,link.id);
    check(p&&!seen.has(link.id),'Unknown or repeated piece link.');
    seen.add(link.id);
    const label=link.label??p.title,kind=link.kind??'related';
    check(typeof label==='string'&&label.trim()&&['post','essay','related'].includes(kind),'Invalid piece label or kind.');
    return {id:p.id,label,kind};
  });
}
function entryFields(doc,row,item) {
  const set={};
  for(const key of ['title','body','section','video','demo'])if(own(item,key))set[key]=item[key];
  const placeAsEntry=item.destination==='entry'||(item.visibility&&item.visibility!=='hidden')||
    ['section','type','preview','links','video','demo'].some(k=>own(item,k));
  if(placeAsEntry && row.destination!==INV) {
    set.destination=INV;set.section=item.section||row.section||M.sections[0];set.preview=HIDDEN;
  }
  if(item.tags)set.tags=M.normalizeTags(item.tags);
  if(item.formats){
    const supplied=[...new Set(item.formats.map(f=>f==='Post'?'Blog post':f))];
    const selected=supplied.find(f=>f==='Essay'||f==='Blog post')||supplied.find(f=>f==='Entry');
    if(selected)set.textFormat=types[selected];
    set.formats=withWritingType(supplied,set.textFormat||writingType(row));
  }
  if(item.links)set.links=links(doc,item.links);
  if(own(item,'type')){
    if(mediaFormats.includes(item.type)){
      // A media shortcut adds one format. Only an explicit formats array replaces plans.
      set.formats=[...new Set([...(set.formats??row.formats),item.type])];
    }else{
      check(own(types,item.type),'Choose Entry, Post, Essay, Video essay, Demo or Reel / Short.');
      set.textFormat=types[item.type];
      set.formats=withWritingType(set.formats??row.formats,set.textFormat);
    }
  }
  if(own(item,'preview'))set.excerpt=item.preview;
  if(item.visibility && (set.destination??row.destination)===INV)set.preview=modes[item.visibility];
  if(item.visibility==='hidden' && row.preview!==HIDDEN && (set.destination??row.destination)!==INV)
    throw Error('Choose an entry or core destination first.');
  if((set.destination??row.destination)!==INV){
    check(!Object.keys(set).some(k=>!['title','body','tags'].includes(k))&&!item.order,'Choose an entry or core destination first.');
  }
  if(item.order)check((set.preview??row.preview)!==HIDDEN,'Choose a visible placement before ordering.');
  return set;
}

// Resolve explicit positions after all visibility changes, so order is independent
// of whether hidden rows or newly added entries came first in the file.
function positionChanges(doc,moves) {
  const groups=new Map(), ops=[];
  for(const move of moves) {
    const {kind,id}=move, section=kind==='piece'?null:M.investigation(doc,id)?.section;
    if(!groups.has(section))groups.set(section,{kind,targets:new Map()});
    const {targets}=groups.get(section);
    check(!targets.has(move.order),'Repeated position '+move.order+' in '+(section||'Core Collections')+'.');
    targets.set(move.order,id);
  }
  for(const [section,{kind,targets}] of groups) {
    const rows=siblings(doc,kind,section), moved=new Set(targets.values()), ids=new Set(rows.map(r=>r.id));
    const rest=rows.filter(r=>!moved.has(r.id)).map(r=>r.id);
    for(const [pos,id] of targets)check(pos<=rows.length&&ids.has(id),'Invalid reader position for '+id+'.');
    const field=section?'order':'coreOrder', current=new Map(rows.map(r=>[r.id,r[field]]));
    let n=0;
    for(let i=1;i<=rows.length;i++){
      const id=targets.get(i)??rest[n++];
      if(current.get(id)!==i)ops.push({op:'update',kind,id,set:{[field]:i}});
    }
  }
  return ops;
}

const modeName=value=>value===OPEN?'Title only':value===LIVE?'Full piece':value;
const labels={title:'Title',destination:'Destination',section:'Section',order:'Order',preview:'Visibility',
  formats:'Formats',tags:'Tags',desc:'Summary',excerpt:'Preview',body:'Body',links:'Links',video:'Video',demo:'Demo',img:'Thumbnail'};
const shownValue=v=>Array.isArray(v)&&!v.length||v===''||v==null?undefined:v;
function fieldsOf(r) {
  if(!r)return {};
  return {...r,destination:r.destination===INV?'Entries':r.destination,preview:modeName(r.preview),
    excerpt:r.destination===CORE?r.corePreview:r.excerpt};
}
// Compare the private manuscript and the actual public projection separately.
// Releasing an unchanged body or withdrawing a preview is a real change too.
function reviewImport(rows,afterRows,before,after) {
  function visible(doc) {
    const entries=new Map(M.publicInvestigations(doc).entries.map(e=>[e.id,e]));
    const pieces=new Map(M.corePieces(doc).map(p=>[p.id,p]));
    return row=>{
      if(!row)return {};
      if(row.destination===CORE) {
        const p=pieces.get(row.pieceId);
        return p?fieldsOf({...p,destination:CORE,preview:LIVE,formats:[p.type],body:p.bodyText,order:p.coreOrder}):{};
      }
      const e=entries.get(row.entryId);
      return e?fieldsOf({...e,destination:INV,preview:e.question?OPEN:e.previewOnly?PREVIEW:FULL,
        formats:['Entry',...e.planned.map(f=>({post:'Blog post',essay:'Essay',video:'Video essay',demo:'Demo',short:'Reel / Short'})[f]||f)]}):{};
    };
  }
  const wasVisible=visible(publicDoc(before,before)), nowVisible=visible(publicDoc(before,after));
  const review=[];
  for(const row of afterRows) {
    if(row.destination===CORE && row.pieceId && !row.id.startsWith('piece:'))continue;
    const old=rows.get(row.id), a=fieldsOf(old), b=fieldsOf(row);
    const was=wasVisible(old), now=nowVisible(row), fields=[];
    for(const [key,label] of Object.entries(labels)) {
      const [from,to,prior,next]=[a,b,was,now].map(record=>shownValue(record[key]));
      const edited=!M.eq(from,to), changed=!M.eq(prior,next);
      if(!edited&&!changed)continue;
      const status=!changed?'Private':next===undefined?'Removed from reader':prior===undefined?'Newly public':'Public update';
      fields.push({key,label,status,from:edited?from:prior,to:edited?to:next,
        ...(edited&&changed&&!M.eq(to,next)&&next!==undefined?{publicValue:next}:{})});
    }
    if(fields.length)review.push({id:row.id,title:row.title,fields});
  }
  return review;
}

export function prepareImport(plan,doc,input,files={}) {
  if(Array.isArray(input))input={items:input};
  keys(input,['items']);
  check(Array.isArray(input.items)&&input.items.length,'Choose a nonempty items array.');
  const rows=writingRows(plan,doc), byId=new Map(rows.map(r=>[r.id,r]));
  const sources=new Set(allRows(plan).map(r=>r.id));
  const registered=new Map(plan.pieceRegister.map(r=>[r.sourceId,r.pieceId]));
  const aliases=new Map();
  for(const row of rows) {
    if(row.entryId)aliases.set('entry:'+row.entryId,row);
    if(row.id.startsWith('piece:'))aliases.set(row.id,row);
  }
  const working=M.clone(doc),seen=new Set(),updates=[],direct=[],moves=[],ops=[],summary=[];
  let next=plan;
  function apply(changes){
    for(const op of changes){
      const r=M.applyOp(working,op,files);
      if(r.errors.length)throw Error(op.id+' — '+r.errors.join(' '));
      ops.push(op);
    }
  }
  function reserve(key){check(!seen.has(key),'Duplicate target '+key+'.');seen.add(key);}
  for(const [i,inputItem] of input.items.entries()){
    try {
      let item=inputItem;
      validate(item);
      const found=item.id&&(byId.get(item.id)||aliases.get(item.id)||aliases.get('entry:'+item.id)||aliases.get('piece:'+item.id));
      if(item.id)check(found,'Unknown ID "'+item.id+'".');
      const row=found||blank(), title=(item.title??row.title).trim();
      check(title,'New items require a title.');
      if(found && Object.keys(item).every(k=>k==='id'||(k==='title'&&item.title===row.title)||
        (k==='visibility'&&item.visibility==='hidden'&&row.preview===HIDDEN)))continue;
      if(found)reserve(row.id);
      // A Core idea with no manuscript can still be listed as an Entry.
      // Never convert an existing piece implicitly.
      const unplacedCore=row.destination===CORE&&!row.pieceId&&row.preview===HIDDEN;
      const entryMode=unplacedCore&&['title','preview'].includes(item.visibility);
      const core=item.destination==='core'||(!item.destination&&row.destination===CORE&&!entryMode);
      let mode;
      if(core){
        check(row.id!==plan.meta.introSourceId,'Edit the Hi introduction separately.');
        check(!item.visibility||['hidden','full'].includes(item.visibility),'Core pieces use hidden or full.');
        check(!['section','formats','video','demo','links'].some(k=>own(item,k)),'For Core, use type and put links in the Markdown.');
        const coreType=own(types,item.type)?({entry:'Note',essay:'Essay',post:'Blog post'})[types[item.type]]:item.type==='Demo'?'Demonstration':item.type;
        if(own(item,'type'))check(M.TYPES.includes(coreType),'Unknown Core type.');
        let pieceId=row.pieceId;
        if(!pieceId && row.destination===CORE) {
          const candidate=M.piece(working,registered.get(row.id));
          if(candidate && M.norm(candidate.title)===M.norm(row.title))pieceId=candidate.id;
        }
        const existing=pieceId?M.piece(working,pieceId):null;
        item=partialEdits(item,row,existing);
        if(unplacedCore&&!existing&&!item.body&&!row.body&&item.visibility!=='full'&&
            !['preview','type','order'].some(k=>own(item,k))) {
          // A hidden idea needs no empty standalone post.
          const set={title};
          if(item.tags)set.tags=M.normalizeTags(item.tags);
          if(own(item,'body'))set.body=item.body;
          updates.push({id:row.id,set});
          summary.push(row.id+' · '+title+' - Hidden Core idea');
          continue;
        }
        if(existing && row.id!=='piece:'+pieceId)reserve('piece:'+pieceId);
        const live=existing&&M.isPieceVisible(working,existing);
        mode=(item.visibility?item.visibility==='full':live)?LIVE:HIDDEN;
        if(item.order)check(mode===LIVE,'Choose full to place a Core piece in order.');
        if(existing?.locked)check(!own(item,'body'),'This piece has a locked manuscript.');
        const data={title,preview:mode,pieceId,body:item.body??existing?.bodyText??row.body,
          tags:item.tags??existing?.tags??row.tags,type:coreType??(existing?existing.type:row.formats.find(f=>M.TYPES.includes(f))??'Essay'),
          img:existing?.img,corePreview:item.preview??existing?.corePreview,
          order:live?M.corePieces(working).findIndex(p=>p.id===pieceId)+1:undefined};
        const out=coreSave(next,working,row,data);
        next=out.plan;apply(out.ops);
        if(item.order)moves.push({kind:'piece',id:out.pieceId,order:item.order});
      } else {
        check(!row.id.startsWith('piece:'),'Use a new Entry with a link to this piece.');
        if(!found){
          const matching=rows.find(r=>r.destination===INV&&M.norm(r.title)===M.norm(title));
          check(!matching,'This entry already exists. Use its ID '+matching?.id+'.');
          reserve('new:'+M.norm(title));
        }
        const set=entryFields(working,row,partialEdits(item,row));
        mode=set.preview??row.preview;
        if(sources.has(row.id))updates.push({id:row.id,set,order:item.order});
        else direct.push({row,set,order:item.order});
      }
      summary.push((found?row.id:'New')+' · '+title+' - '+modeName(mode)+' · '+Object.keys(inputItem).filter(k=>k!=='id'&&k!=='visibility').join(', '));
    } catch(e){throw Error('Item '+(i+1)+' — '+e.message);}
  }
  if(updates.length) {
    const result=reviseInventory(next,working,updates);
    next=result.plan;apply(result.ops);
    const changed=new Map(allRows(next).map(r=>[r.id,r]));
    for(const u of updates)if(u.order)moves.push({kind:'investigation',id:changed.get(u.id).entryId,order:u.order});
  }
  for(const {row,set,order} of direct){
    const live=siblings(working,'investigation',row.section);
    const pos=live.findIndex(r=>r.id===row.entryId);
    const out=entrySave(next,working,row,{...row,...set,order:pos>=0&&(!set.section||row.section===set.section)?pos+1:undefined});
    next=out.plan;apply(out.ops);
    if(order)moves.push({kind:'investigation',id:out.entryId,order});
  }
  apply(positionChanges(working,moves));
  check(summary.length,'No changes found. Edit the template before importing.');
  const review=reviewImport(byId,writingRows(next,working),doc,working);
  return {plan:next,ops,summary,review};
}
