import * as M from './model.js';
import { INV, CORE, INSIDE, OPEN, FULL, HIDDEN, destinations, formats, modes, shown, siblings } from './inventory-model.js';
import { newItem, blank, pieceKey, LIVE, writingRows, coreSave, entrySave, batchSave, pieceFormats } from './writing.js';

// This endpoint exists only on the local review server, never on the public site.
export async function reviewRequest(data) {
  const token=document.querySelector('meta[name=blawg-review]')?.content;
  if (!token) throw Error('Open the local review editor.');
  const res=await fetch('/_review',{method:data?'POST':'GET',cache:'no-store',
    headers:{'X-Blawg-Review':token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  if (!res.ok) throw Error(await res.text() || 'Reload the local editor.');
  return res.json();
}
function download(obj,name) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));
  link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
export function inventoryEditor(api) {
  const {$,$$,S,h,work,go,notice,addOps,modal,pickPiece,insertImage,takesImages,insertTable,renderMarkdown}=api;
  const plan=S.review.plan, doc=work(), rows=writingRows(plan,doc), byId=new Map(rows.map(r=>[r.id,r]));
  const source=new Map(plan.sources.map(s=>[s.id,s])), old=new Map(plan.legacyBoard.map(l=>[l.id,l]));
  const matches=new Map(plan.pieceRegister.map(p=>[p.sourceId,p]));
  const core=M.corePieces(doc);
  const ui=S.library ||= {id:rows[0].id, q:'',set:'all',dest:'',mode:'',tag:'',section:'',sort:'source',selected:new Set(),top:0};
  if(!byId.has(ui.id)&&ui.id!==newItem)ui.id=rows[0].id;
  const coreOrder=new Map(core.map((p,i)=>[p.id,i+1]));
  const isPiece=row=>row.id.startsWith('piece:');
  const isEntry=row=>row.id.startsWith('entry:');
  const describe=row=>isPiece(row)?(row.preview===LIVE?'Core · '+coreOrder.get(row.pieceId):row.pieceState==='seed'?'Seed':'Draft')
    :row.preview===LIVE?'Core':row.preview===OPEN?'Open question':row.preview===FULL?'Entry':row.destination===INV?'Entry draft':row.destination;
  const opts=(values,selected,any)=> (any?`<option value="">${h(any)}</option>`:'')+values.map(v=>`<option value="${h(v)}" ${v===selected?'selected':''}>${h(values===destinations && v===INV?'Entries':v)}</option>`).join('');
  const button=(id,text,cls='ghost')=>`<button type="button" class="${cls}" id="lib-${id}">${h(text)}</button>`;
  const tags=M.normalizeTags([...rows.flatMap(r=>r.tags),...doc.pieces.flatMap(p=>p.tags||[])]).sort((a,b)=>a.localeCompare(b));
  const origins=new Map();
  for(const row of rows) {
    if(isPiece(row))continue;
    const target=row.pieceId||matches.get(row.id)?.pieceId;
    if(target)origins.set(target,[...(origins.get(target)||[]),row.id]);
  }
  const terms=r=>[r.id,r.pieceId,isPiece(r)?origins.get(r.pieceId)?.join(' '):'',r.title,r.desc,r.corePreview,r.editorNote,r.entryId,r.body,...r.formats,r.section,describe(r),source.get(r.id)?.originalTitle,...(old.get(r.legacyId)?.notes||[]).flat(),...r.tags].join(' ').toLowerCase();
  const key=new Map(rows.map(r=>[r.id,terms(r)]));
  const screen=$('#main');
  screen.innerHTML=`<div class="library ${ui.edit?'editing':''}">
    <section class="lib-index">
      <div class="lib-head"><h2>Writing</h2>${button('backup','Backup')}${button('new','+ New','alt')}</div>
      <input type="search" id="lib-find" placeholder="Search titles, text, tags or IDs" aria-label="Search all writing" value="${h(ui.q)}">
      <div class="lib-grid">
        <select aria-label="Source" id="lib-set"><option value="all">All writing</option><option value="original">${plan.sources.length} originals</option><option value="pieces">${doc.pieces.length} pieces</option><option value="companions">${plan.companions.length} linked treatments</option><option value="both">Originals + treatments</option><option value="core">Core in reader order</option><option value="entries">Entries in reader order</option></select>
        <select aria-label="Destination filter" id="lib-dest">${opts(destinations,ui.dest,'All destinations')}</select>
      </div>
      <details class="lib-refine" ${ui.refine?'open':''}><summary>More filters &amp; sorting</summary><div class="lib-grid">
        <select aria-label="Visibility filter" id="lib-mode">${opts([...new Set(Object.values(modes).flat())],ui.mode,'All visibility')}</select>
        <select aria-label="Section filter" id="lib-section">${opts(M.sections,ui.section,'All sections')}</select>
        <select aria-label="Topic filter" id="lib-tag">${opts(tags,ui.tag,'All tags')}</select>
        <select aria-label="Sort inventory" id="lib-sort"><option value="source">Source order</option><option value="reader">Reader order</option><option value="title">Title A–Z</option></select>
      </div></details>
      <div class="lib-head lib-quick">${button('core-list','Core order')}${button('entry-list','Entries')}${button('intro','Entries intro')}</div>
      <div class="lib-head"><span id="lib-count" role="status"></span>${button('reset','Reset')}${button('select','Select results')}</div>
      <div id="lib-batch" hidden><div class="row"><b id="lib-size"></b>${button('batch-tag','Add tags')}${button('batch-section','Move')}${button('batch-show','Open questions')}${button('batch-hide','Hide')}${button('none','Clear')}</div></div>
      <div class="list" id="lib-list"></div>
    </section>
    <section class="lib-panel" id="lib-editor"></section>
  </div>`;
  let dirty=false, filtered=[];
  const list=$('#lib-list'), panel=$('#lib-editor');
  S.beforeGo=()=>!S.saving&&(!dirty||confirm('Discard unsaved changes to this item?'));
  S.invDirty=()=>dirty;
  const safe=()=>!S.saving && (!dirty || S.beforeGo());
  function select(id,force=false) {
    if(!force && !safe())return;
    dirty=false; ui.id=id;ui.edit=true;ui.top=list.scrollTop;
    go('inventory'); window.scrollTo(0,0);
  }
  function batchCount(){
    $('#lib-batch').hidden=!ui.selected.size;
    $('#lib-size').textContent=ui.selected.size+' selected';
  }
  const entrySort=(a,b)=>M.sections.indexOf(a.section)-M.sections.indexOf(b.section)||(a.order||Infinity)-(b.order||Infinity);
  const scope=r=>({
    all:true,original:source.has(r.id),pieces:isPiece(r),both:!isPiece(r)&&!isEntry(r),companions:!isPiece(r)&&!isEntry(r)&&!source.has(r.id),
    core:isPiece(r)&&r.preview===LIVE,entries:shown(r)
  })[ui.set];
  function draw() {
    const words=ui.q.toLowerCase().trim().split(/\s+/);
    filtered=rows.filter(r=>scope(r)&&(!ui.dest||ui.dest===r.destination)&&
      (!ui.mode||ui.mode===r.preview)&&(!ui.section||ui.section===r.section)&&(!ui.tag||r.tags.some(t=>t.toLowerCase()===ui.tag.toLowerCase()))&&
      words.every(w=>key.get(r.id).includes(w)));
    if(ui.set==='core')filtered.sort((a,b)=>coreOrder.get(a.pieceId)-coreOrder.get(b.pieceId));
    else if(ui.set==='entries')filtered.sort(entrySort);
    else if (ui.sort==='title')filtered.sort((a,b)=>a.title.localeCompare(b.title));
    else if (ui.sort==='reader')filtered.sort((a,b)=>destinations.indexOf(a.destination)-destinations.indexOf(b.destination) ||
      M.sections.indexOf(a.section)-M.sections.indexOf(b.section) || (a.order||Infinity)-(b.order||Infinity));
    $('#lib-core-list').classList.toggle('active',ui.set==='core');
    $('#lib-entry-list').classList.toggle('active',ui.set==='entries');
    $('#lib-count').textContent=filtered.length+' matches';
    list.innerHTML=filtered.map(r=>`<div class="lib-row"><input type="checkbox" data-select="${h(r.id)}" aria-label="Select ${h(r.title)}" ${ui.selected.has(r.id)?'checked':''}>
      <button class="item ${ui.id===r.id?'on':''}" data-id="${h(r.id)}"><span>${h(r.title)}</span><small class="meta">${isPiece(r)?'Piece':isEntry(r)?'Entry':h(r.id)} · <span class="${shown(r)||r.preview===LIVE?'acc2':''}">${h(describe(r))}</span>${isPiece(r)&&r.formats[0]?' · '+h(r.formats[0]):''}</small></button></div>`).join('')||'<p class="dim">No matches. Try resetting the filters.</p>';
    batchCount();
  }
  list.onclick=e=>{
    const el=e.target.closest('button[data-id]');
    if (el) select(el.dataset.id);
    const id=e.target.dataset.select;
    if (id) { if(e.target.checked)ui.selected.add(id);else ui.selected.delete(id);batchCount(); }
  };
  list.onscroll=()=>{ui.top=list.scrollTop;};
  for(const k of ['set','dest','mode','section','tag','sort']){
    const input=$('#lib-'+k);input.value=ui[k];
    input.onchange=()=>{ui[k]=input.value;draw();list.scrollTop=0;};
  }
  $('#lib-find').oninput=e=>{ui.q=e.target.value;draw();list.scrollTop=0;};
  $('.lib-refine').ontoggle=e=>{ui.refine=e.target.open;};
  $('#lib-new').onclick=()=>{if(!safe())return;dirty=false;ui.newCore=ui.set==='core';select(newItem,true);};
  $('#lib-intro').onclick=()=>{if(!safe())return;dirty=false;S.inv={id:'intro:',q:'',section:'',edit:true};go('investigations');};
  for(const [k,target] of [['core-list','core'],['entry-list','entries']])$('#lib-'+k).onclick=()=>{
    $('#lib-reset').click();ui.set=target;$('#lib-set').value=target;draw();list.scrollTop=0;
  };
  $('#lib-reset').onclick=()=>{
    Object.assign(ui,{q:'',dest:'',mode:'',section:'',tag:'',set:'all',sort:'source',top:0});
    $('#lib-find').value='';for (const k of ['dest','mode','section','tag','set','sort'])$('#lib-'+k).value=ui[k];
    draw();list.scrollTop=0;
  };
  $('#lib-select').onclick=()=>{filtered.forEach(r=>ui.selected.add(r.id));draw();};
  $('#lib-none').onclick=()=>{ui.selected.clear();draw();};
  $('#lib-backup').onclick=()=>{
    if (dirty || S.saving) return notice('Save this item first, then make a backup.',true);
    if(S.review.hosted) {
      if(confirm('This backup contains your private writing in plain text. Store it somewhere private.')) download(api.backup(),'BLAWG-private-writing.json');
      return;
    }
    download({schema:'blawg.local-review/1',private:true,...S.review,ops:S.ops,files:S.files},'BLAWG-private-review.json');
  };
  async function commit(changes,after) {
    if(S.saving)return;
    screen.inert=true;
    try {
      const next=batchSave(plan,doc,changes);
      if(!await addOps(next.ops,{},next.plan))return;
      dirty=false;ui.selected.clear();notice('Saved locally. '+changes.length+' item'+(changes.length===1?'':'s')+' updated.');
      if(after)after();else go('inventory');
    } catch(err){notice(err.message,true);}
    finally{screen.inert=false;}
  }
  async function batch(action){
    if(dirty)return notice('Save your open item first.',true);
    const records=[...ui.selected].map(id=>byId.get(id));
    if(!records.length)return;
    const extra=action==='tag'?'<label>Tags, separated by commas<input id="batch-value"></label>':action==='section'?
      `<label>Entry section<select id="batch-value">${opts(M.sections)}</select></label>`:'';
    const message={show:'Show as open questions',hide:'Hide placements',tag:'Add tags to',section:'Move entries'}[action];
    if (['section','show'].includes(action)&&records.some(r=>r.destination!==INV))return notice('Select only entries for this action.',true);
    if (action==='show'&&records.some(r=>r.body||r.links.length||r.video||r.demo))return notice('Choose only title-only items for open questions.',true);
    if (action==='hide'&&records.some(r=>r.destination!==INV))return notice('Hide is for entries. Open a piece to change its visibility.',true);
    if(await modal(`<h2>${message} · ${records.length} selected</h2>${extra}<p>Applies to the entire selection, including records outside this filter.</p>`,
      [{label:'Cancel',value:0,cls:'ghost'},{label:'Apply locally',value:1}])!==1)return;
    const value=$('#batch-value')?.value.trim();
    if(extra&&!value)return;
    await commit(records.map(r=>({id:r.id,set:action==='tag'?{tags:[...r.tags,...value.split(',')]}:action==='section'?{section:value}:{preview:action==='show'?OPEN:HIDDEN}})));
  }
  for (const action of ['tag','section','show','hide'])$('#lib-batch-'+action).onclick=()=>batch(action);
  draw();list.scrollTop=ui.top;
  const r=ui.id===newItem?{...blank(),destination:ui.newCore?CORE:INV}:byId.get(ui.id), src=source.get(r.id), legacy=old.get(r.legacyId), match=matches.get(r.id);
  const links=M.clone(r.links), choices=rows.filter(a=>!isEntry(a)&&a.destination===INV&&a.id!==r.id);
  const relatives=rows.filter(a=>a.id!==r.id&&(a.insideId===r.id||r.insideId===a.id||a.sourceIds.some(x=>r.sourceIds.includes(x))));
  const nativeId=r.entryId&&M.investigation(doc,r.entryId)?.id;
  const privateRow=!isPiece(r)&&!isEntry(r)&&r.id!==newItem;
  const rank=r.destination===INV?siblings(doc,'investigation',r.section).findIndex(e=>e.id===r.entryId)+1:0;
  const titleOf=id=>M.piece(doc,id)?.title||id;
  const associated=M.piece(doc,r.pieceId);
  const candidate=M.piece(doc,match?.pieceId)||doc.pieces.find(p=>M.norm(p.title)===M.norm(r.title));
  const possible=doc.pieces.slice().sort((a,b)=>a.title.localeCompare(b.title));
  const eligible=privateRow?destinations:[INV,CORE];
  const markDirty=()=>{dirty=true;$('#save-state').textContent='Unsaved edit';};
  const startType=pieceFormats.find(f=>r.formats.includes(f))||(r.formats.includes('Demo')?'Demonstration':'Blog post');
  const initial=associated?.id||'';
  const introItem=r.id===plan.meta.introSourceId;
  const fmt=privateRow?formats:formats.filter(f=>['Entry','Blog post','Video essay','Demo','Essay','Reel / Short'].includes(f));
  panel.innerHTML=`<div class="lib-head lib-actions">
      ${button('back','← Browse')}<span class="acc2">${isPiece(r)?'Piece':isEntry(r)?'Entry':r.id===newItem?'New':h(r.id)}</span><span class="grow"></span>
      ${button('preview','Preview','alt')}${button('save','Save','primary')}${button('next','Save + next')}
    </div>
    <label>Title<input id="lib-title" value="${h(r.title)}" placeholder="Untitled"></label>
    <div class="lib-grid lib-placement">
      <label>Destination<select id="lib-place">${opts(eligible,r.destination).replace('>Investigations<','>Entries<')}</select></label>
      <label>Visibility<select id="lib-visibility"></select></label>
      <label id="lib-sec-box">Section<select id="lib-sec">${opts(M.sections,r.section)}</select></label>
      <label id="lib-type-box">Format<select id="lib-type">${opts(pieceFormats,startType,'Unspecified')}</select></label>
      <label id="lib-order-box"><span id="lib-order-label">Position</span><span class="lib-position">${button('up','↑')}${button('down','↓')}<input aria-label="Reader position" id="lib-order" type="number" min="1" step="1" placeholder="Last"></span></label>
    </div>
    <label id="lib-parent-box">Include inside<select id="lib-parent"><option value="">Choose an entry</option>${choices.map(a=>`<option value="${h(a.id)}" ${r.insideId===a.id?'selected':''}>${h(a.title)}</option>`).join('')}</select></label>
    <div id="lib-core-box">
      <label id="lib-manuscript">Manuscript<select id="lib-core"><option value="">Create from this text</option>${possible.map(p=>`<option value="${h(p.id)}" ${initial===p.id?'selected':''}>${h(p.title)} · ${p.state}</option>`).join('')}</select></label>
      <label id="lib-keep-link"><input type="checkbox" id="lib-also-link" checked> Link the piece from the existing entry when available</label>
    </div>
    <p id="lib-context" class="dim"></p>
    ${candidate&&candidate.id!==initial?button('candidate','Use existing '+candidate.state+' · '+candidate.title):''}
    <label>Tags<input id="lib-tags" value="${h(r.tags.join(', '))}" placeholder="Music, Software, Philosophy"></label>
    <details id="lib-formats-box" class="lib-extra"><summary>Planned formats <span id="lib-plans"></span></summary><div class="lib-formats">${fmt.map(f=>`<label><input type="checkbox" value="${h(f)}" ${r.formats.includes(f)?'checked':''}> ${h(f)}</label>`).join('')}</div></details>
    <div id="lib-excerpt">
      <div class="lib-head"><span>Core preview</span>${button('excerpt-use','Use selected text')}${button('excerpt-auto','Use opening')}${button('desc-link','Link')}</div>
      <textarea aria-label="Core preview" id="lib-desc" rows="4" placeholder="Leave blank to show the opening paragraphs, or write a custom preview here."></textarea>
      <div class="lib-head lib-picture"><span id="lib-img-info"></span>${button('cover','Preview picture')}${button('clear-cover','Remove picture')}<input hidden type="file" id="lib-file" accept=".png,.jpg,.jpeg,image/png,image/jpeg"></div>
    </div>
    <div id="lib-writing">
      <div class="lib-head"><span id="lib-text-label">Reader text · Markdown</span>${button('image','Picture')}${button('link','Link')}${button('table','Table')}</div>
      <textarea rows="8" aria-label="Reader text" id="lib-body" placeholder="Write here when you're ready.">${h(r.body)}</textarea>
      <div id="lib-media"><div id="lib-links"></div>
      <div class="row">${button('attach','+ Link a piece','alt')}${button('native','Develop or split →')}</div>
      <div class="lib-grid"><label>Available video essay<input id="lib-video" value="${h(r.video)}" type="url" placeholder="YouTube URL"></label>
      <label>Available demonstration<input id="lib-demo" value="${h(r.demo)}" type="url" placeholder="https://"></label></div></div>
    </div>
    <div class="row">${button('piece','Full piece introduction, map & artwork')}</div>
    <div id="lib-notes" ${privateRow?'':'hidden'}>
      <label>Private editorial note<textarea rows="3" id="lib-note">${h(r.editorNote)}</textarea></label>
      <div id="lib-relations"></div>
      <details><summary>Source and earlier notes</summary><p>${h(src?.originalTitle||r.sourceIds.map(id=>source.get(id)?.originalTitle).join(' / '))}</p>
        ${(legacy?.notes||[]).map(([label,text])=>`<p><strong>${h(label)}</strong> · ${h(text)}</p>`).join('')}<p>${h(src?.publicNow?.location||'')}</p>
      </details>
    </div>`;
  function leave(view,pieceId) {
    if(!safe())return;
    dirty=false;
    if(pieceId){S.sel=pieceId;S.q='';S.pf='all';}
    go(view);
  }
  $('#lib-back').onclick=()=>{if(safe()){dirty=false;ui.edit=false;go('inventory');}};
  $('#lib-native').hidden=!nativeId;
  $('#lib-native').onclick=()=>{S.inv={id:nativeId,q:'',section:'',edit:true};leave('investigations');};
  $('#lib-relations').innerHTML=relatives.map(a=>`<button class="ghost" data-jump="${h(a.id)}">${h(a.id)} · ${h(a.title)} →</button>`).join('');
  for (const b of $$('[data-jump]',panel))b.onclick=()=>select(b.dataset.jump);
  const field=k=>$('#lib-'+k), val=k=>field(k).value;
  const body=field('body'), desc=field('desc');
  let picture=null, displayed='', wasCore=null;
  const stashes=new Map();
  const isCore=()=>val('place')===CORE&&!introItem;
  const target=()=>M.piece(doc,val('core'));
  const shortRecord=()=>nativeId&&M.investigation(doc,nativeId);
  function rankText(){
    const inCore=isCore(), sec=val('sec');
    const siblingsHere=siblings(doc,inCore?'piece':'investigation',sec);
    const max=siblingsHere.length+(siblingsHere.some(x=>x.id===(inCore?val('core'):nativeId))?0:1);
    field('order-label').textContent=(inCore?'Core position':'Position in section')+' · 1–'+Math.max(1,max);
    field('order').max=String(max);
    field('order').placeholder='Last ('+max+')';
  }
  function drawCover(){
    const box=field('img-info'); box.textContent='';
    if(picture) {
      const img=document.createElement('img'); img.alt='Preview picture';img.className='thumb';
      img.src=api.previewImages()[picture]||new URL('../'+picture,location.href).href;box.append(img);
    }
    field('clear-cover').hidden=!picture;
    field('cover').textContent=picture?'Change picture':'+ Preview picture';
  }
  function snapshotFields(){
    return {title:val('title'),body:body.value,tags:val('tags'),type:val('type'),desc:desc.value,picture,
      visibility:val('visibility'),order:val('order')};
  }
  function loadFields(coreMode){
    const p=coreMode&&target();
    const key=coreMode?'core:'+val('core'):'writing';
    if(displayed)stashes.set(displayed,snapshotFields());
    const prior=stashes.get('writing');
    const fromNew=p?.state==='seed'&&!p.bodyText.trim()?stashes.get('core:'):null;
    const data=stashes.get(key);
    if(data) {
      field('title').value=data.title;body.value=data.body;field('tags').value=data.tags;
      field('type').value=data.type;desc.value=data.desc;picture=data.picture;
    } else if(p) {
      field('title').value=p.title;
      const transfer=p.state==='seed'&&!p.bodyText.trim()?(fromNew||prior):null;
      body.value=p.locked?'':p.bodyText||transfer?.body||'';
      if(transfer){field('title').value=transfer.title||p.title;}
      field('tags').value=transfer?M.normalizeTags([...(p.tags||[]),...transfer.tags.split(',')]).join(', '):(p.tags?.length?p.tags:r.tags).join(', ');
      field('type').value=fromNew?.type||p.type||startType;
      desc.value=fromNew?.desc||(p.corePreview??p.desc??'');picture=fromNew?.picture||p.img||transfer?.picture||null;
    } else {
      field('title').value=prior?.title??r.title;
      body.value=prior?.body??r.body;
      field('tags').value=prior?.tags??r.tags.join(', ');
      field('type').value=startType;
      desc.value='';picture=null;
    }
    displayed=key;wasCore=coreMode;
    field('order').value=data?.order??fromNew?.order??(coreMode?coreOrder.get(p?.id)||'':rank||'');
    body.readOnly=!!p?.locked;
    drawCover();
    return data||fromNew;
  }
  function displayFormats(){
    const labels=$$('.lib-formats input:checked').map(i=>i.value).filter(v=>v!=='Entry');
    field('plans').textContent=labels.join(' · ')||'None';
  }
  function adjust(reload=false) {
    const dest=val('place'), coreMode=isCore(), p=coreMode&&target();
    if(reload) {
      const data=wasCore!==coreMode||coreMode?loadFields(coreMode):null;
      const visibility=coreMode?(data?.visibility||(p&&M.isPieceVisible(doc,p)?LIVE:HIDDEN)):
        dest===r.destination?(data?.visibility||r.preview):modes[dest][0];
      field('visibility').innerHTML=modes[dest].map(s=>{
        const label=coreMode?(s===LIVE?'Show in Core':'Private draft'):s===LIVE?'Pinned above writing':s;
        return `<option value="${h(s)}" ${s===visibility?'selected':''}>${h(label)}</option>`;
      }).join('');
    }
    field('visibility').disabled=dest===CORE&&introItem;
    field('sec-box').hidden=dest!==INV;
    field('type-box').hidden=!coreMode;
    field('order-box').hidden=!coreMode&&(dest!==INV||val('visibility')===HIDDEN);
    field('parent-box').hidden=dest!==INSIDE;
    field('core-box').hidden=!coreMode;
    field('manuscript').hidden=isPiece(r);
    field('keep-link').hidden=!shortRecord()||shortRecord().question||shortRecord().links.some(l=>l.id===val('core'));
    field('piece').hidden=!p;
    field('formats-box').hidden=dest===CORE;
    field('writing').hidden=false;
    field('excerpt').hidden=!coreMode;
    field('text-label').textContent=coreMode?'Full piece · Markdown':dest===CORE?'Hi · Markdown':dest===INV?'Entry · Markdown':'Private manuscript · Markdown';
    field('media').hidden=dest!==INV;
    if(field('candidate'))field('candidate').hidden=!coreMode||isPiece(r)||!!p;
    const text={
      [INV]:val('visibility')===OPEN?'Only the title will show.':val('visibility')===FULL?'Readers can expand this entry in place.':'This entry stays private until you choose a reader placement.',
      [CORE]:introItem?'Hi stays above the sidebar.':p?.locked?'The body of this piece is locked.':
        val('visibility')===LIVE?'Readers can expand the preview and open the full piece.':'Choose Show in Core when the piece is ready.',
      [INSIDE]:'Keep this material with its parent. It has no independent public row.',
      Projects:'Projects appear within Current and Future Project Experiments.',
      Private:'This manuscript stays in your private library.'
    };
    const context=field('context');context.textContent=text[dest];
    if(coreMode&&p?.group&&doc.groups.some(g=>g.id===p.group&&g.hidden))context.append(' Showing this piece removes it from its hidden map group.');
    if(coreMode&&shown(r))context.append(' Your original entry stays in Entries.');
    if(!coreMode&&isPiece(r))context.append(' The independent piece stays in your library.');
    if(dest==='Projects'||introItem&&dest===CORE){
      const b=document.createElement('button');b.className='ghost';b.textContent=dest==='Projects'?'Open project piece':'Edit other introductions';
      b.onclick=()=>dest==='Projects'?select(pieceKey(byId.get(plan.meta.projectSourceId).pieceId)):leave('site');
      context.append(' ',b);
    }
    rankText();displayFormats();
  }
  field('place').onchange=()=>adjust(true);field('visibility').onchange=()=>adjust();
  field('core').onchange=()=>adjust(true);
  field('sec').onchange=()=>{field('order').value=val('sec')===r.section?rank||'':'';rankText();};
  $('.lib-formats',panel).onchange=displayFormats;
  for(const [name,offset] of [['up',-1],['down',1]]){
    field(name).setAttribute('aria-label',offset===1?'Move down':'Move up');
    field(name).onclick=()=>{
      const last=Number(field('order').max);
      field('order').value=Math.max(1,Math.min(last,(Number(val('order'))||last)+offset));markDirty();
    };
  }
  field('piece').onclick=()=>leave('pieces',val('core'));
  if(field('candidate'))field('candidate').onclick=()=>{
    field('core').value=candidate.id;adjust(true);markDirty();
  };
  field('excerpt-use').onclick=()=>{
    const selected=body.value.slice(body.selectionStart,body.selectionEnd);
    if(!selected.trim())return notice('Select part of the full text first.',true);
    desc.value=selected.trim();markDirty();desc.focus();
  };
  field('excerpt-auto').onclick=()=>{desc.value='';markDirty();};
  field('cover').onclick=()=>field('file').click();
  field('file').onchange=async e=>{
    if(!e.target.files[0])return;
    try{picture=await api.previewPicture(e.target.files[0]);drawCover();markDirty();}
    catch(error){notice(error.message,true);}
    e.target.value='';
  };
  field('clear-cover').onclick=()=>{picture=null;drawCover();markDirty();};
  adjust(true);
  field('image').onclick=()=>insertImage(body);takesImages(body);takesImages(desc);
  field('table').onclick=()=>insertTable(body);
  async function insertLink(ta) {
    const id=await pickPiece(doc,isCore()?val('core'):null);if(!id)return;
    const caption=ta.value.slice(ta.selectionStart,ta.selectionEnd)||titleOf(id);
    ta.setRangeText('['+caption.replace(/[\[\]]/g,'')+'](piece:'+id+')',ta.selectionStart,ta.selectionEnd,'end');
    markDirty();ta.focus();
  }
  field('link').onclick=()=>insertLink(body);
  field('desc-link').onclick=()=>insertLink(desc);
  function showLinks() {
    field('links').innerHTML=links.map((l,i)=>`<div class="lib-link"><span>${h(titleOf(l.id))}${core.some(p=>p.id===l.id)?'':' · unavailable'}</span>
      <input aria-label="Link label" value="${h(l.label)}">
      <select aria-label="Link type">${['related','essay','post'].map(k=>`<option ${l.kind===k?'selected':''}>${k}</option>`).join('')}</select>
      <button class="ghost" data-remove="${i}" aria-label="Remove link">×</button></div>`).join('');
    $$('.lib-link',panel).forEach((div,i)=>{
      $('input',div).oninput=e=>links[i].label=e.target.value;
      $('select',div).onchange=e=>links[i].kind=e.target.value;
      $('button',div).onclick=()=>{links.splice(i,1);dirty=true;showLinks();};
    });
  }
  field('attach').onclick=async()=>{
    const id=await pickPiece(doc);if(!id||links.some(l=>l.id===id))return;
    links.push({id,label:titleOf(id).trim(),kind:'related'});dirty=true;showLinks();
  };
  showLinks();
  panel.oninput=panel.onchange=markDirty;
  function change() {
    const dest=val('place');
    const set={title:val('title'),destination:dest,preview:val('visibility'),tags:val('tags').split(','),
      formats:$$('.lib-formats input:checked').map(i=>i.value),editorNote:val('note'),body:body.value,insideId:val('parent')||null};
    if(dest===INV) Object.assign(set,{section:val('sec'),video:val('video').trim(),demo:val('demo').trim(),links});
    if(!field('order-box').hidden&&val('order')) {
      if(!field('order').checkValidity())throw Error('Choose a position within the displayed range.');
      set.order=Number(val('order'));
    }
    if(isCore())Object.assign(set,{pieceId:val('core')||null,type:val('type'),corePreview:desc.value,img:picture,link:!field('keep-link').hidden&&field('also-link').checked});
    return set;
  }
  function pending() {
    const set=change();
    return isCore()?coreSave(plan,doc,r,set):entrySave(plan,doc,r,set);
  }
  async function save(next) {
    if(S.saving)return;
    try{
      const nextId=filtered[filtered.findIndex(x=>x.id===r.id)+1]?.id;
      if(!isCore()&&r.destination===INV&&val('place')!==INV){
        const childCount=rows.filter(child=>child.destination===INSIDE&&child.insideId===r.id).length;
        if(childCount&&!confirm('Move the '+childCount+' linked items to Private and keep their text?'))return;
      }
      if(isCore()&&target()?.state==='live'&&val('visibility')===HIDDEN&&!confirm('Remove this piece from the local reader and keep it as a private draft?'))return;
      const result=pending();
      const trial=M.applyOps(doc,result.ops,S.files);
      if(trial.errorCount)throw Error(trial.results.flatMap(t=>t.errors).join('; '));
      screen.inert=true;
      if(!await addOps(result.ops,{},result.plan))return;
      dirty=false;ui.selected.clear();
      const coreMode=isCore();
      notice(S.review.hosted?'Saved privately.':coreMode&&val('visibility')===LIVE?'Saved locally in Core Collections.':'Saved locally.');
      select(next&&nextId?nextId:result.id,true);
    }catch(err){notice(err.message,true);}
    finally{screen.inert=false;}
  }
  field('save').onclick=()=>save(false);field('next').onclick=()=>save(true);
  panel.onkeydown=e=>{if ((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();save(e.shiftKey);}};
  field('preview').onclick=async()=>{
    try {
      const coreMode=isCore(), set=change();
      let result,trial;
      if(!coreMode) {
        result=pending();trial=M.applyOps(doc,result.ops,S.files);
        if(trial.errorCount)throw Error(trial.results.flatMap(t=>t.errors).join('; '));
      }
      const dialog=document.createElement('dialog');dialog.className='i-preview';
      dialog.innerHTML='<div class="row"><span>Reader preview</span><button class="ghost">Close ×</button></div><iframe title="Reader preview"></iframe>';
      const iframe=$('iframe',dialog);
      let ready,check;
      if(coreMode||introItem&&set.destination===CORE){
        const piece={...M.newPiece('preview'),...target(),title:set.title,corePreview:set.corePreview,type:set.type,
          img:picture,tags:M.normalizeTags(set.tags),bodyText:set.body};
        iframe.onload=()=>{
          let attempts=0;
          check=setInterval(()=>{
            const fn=coreMode?iframe.contentWindow?.BlawgCorePreview:iframe.contentWindow?.BlawgHiPreview;
            if(typeof fn==='function') {
              clearInterval(check);fn(piece,set.body,api.previewImages());iframe.style.visibility='visible';
            } else if(++attempts>120) {clearInterval(check);dialog.close();notice('The preview did not load. Reopen it to try again.',true);}
          },50);
        };
        iframe.style.visibility='hidden';iframe.src='index.html#collections';
      }else if(shown(set)){
        const page=M.publicInvestigations(trial.doc);
        ready=e=>{
          if(e.origin===location.origin&&e.source===iframe.contentWindow&&e.data?.type==='blawg:ready')
            iframe.contentWindow.postMessage({type:'blawg:investigations',page,images:api.previewImages()},location.origin);
        };
        window.addEventListener('message',ready);
        iframe.src='index.html?inv-preview=1#entries&entry='+encodeURIComponent(result.entryId);
      }else{
        const text=renderMarkdown(set.body||'');
        await modal(`<h2>Private · ${h(set.title)}</h2><div class="preview">${text}</div>`,[{label:'Close',value:'close'}]);
        return;
      }
      dialog.onclose=()=>{clearInterval(check);if(ready)window.removeEventListener('message',ready);dialog.remove();};
      $('button',dialog).onclick=()=>dialog.close();document.body.appendChild(dialog);dialog.showModal();
    }catch(err){notice(err.message,true);}
  };
}

