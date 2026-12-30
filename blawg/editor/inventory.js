import * as M from './model.js';
import { publicDoc } from './private-publish.js';
import { markdownTools, contrastWarnings, contrastWarning } from './markdown-tools.js';
import { INV, CORE, INSIDE, OPEN, PREVIEW, FULL, HIDDEN, destinations, modes, shown, siblings, positioningOps } from './inventory-model.js';
import { prepareImport, exportTemplate } from './writing-import.js';
import { newItem, blank, pieceKey, LIVE, writingRows, coreSave, entrySave, batchSave, pieceFormats, writingType, withWritingType, mediaFormats, writingFormats } from './writing.js';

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
  const defaults={q:'',set:'all',dest:'',format:'',mode:'',tag:'',section:'',sort:'source',top:0};
  let linked;
  if(!S.library){
    const params=new URLSearchParams(location.search);
    const entry=params.get('writing'), piece=params.get('piece');
    linked=piece?byId.get(pieceKey(piece)):entry?rows.find(row=>row.entryId===entry)||byId.get(entry):null;
    if((entry||piece)&&!linked)notice('This item is missing from this copy of Writing. Search the library below.',true);
  }
  const ui=S.library ||= {id:linked?.id||rows[0].id,edit:!!linked,...defaults,selected:new Set()};
  if(!byId.has(ui.id)&&ui.id!==newItem)ui.id=rows[0].id;
  const coreOrder=new Map(core.map((p,i)=>[p.id,i+1]));
  const isPiece=row=>row.id.startsWith('piece:');
  const isEntry=row=>row.id.startsWith('entry:');
  const entriesAndUnplaced=r=>r.destination===INV||(!isPiece(r)&&!isEntry(r)&&r.preview===HIDDEN);
  const describe=row=>isPiece(row)?(row.preview===LIVE?'Core · '+coreOrder.get(row.pieceId):row.pieceState==='seed'?'Seed':'Draft')
    :row.preview===LIVE?'Core':row.preview===OPEN?'Title only':row.preview===PREVIEW?PREVIEW:row.preview===FULL?FULL:row.destination===INV?'Entry draft':row.destination;
  const opts=(values,selected,any)=> (any?`<option value="">${h(any)}</option>`:'')+values.map(v=>`<option value="${h(v)}" ${v===selected?'selected':''}>${h(values===destinations && v===INV?'Entries':v===OPEN?'Title only':v)}</option>`).join('');
  const button=(id,text,cls='ghost')=>`<button type="button" class="${cls}" id="lib-${id}">${h(text)}</button>`;
  const tags=M.normalizeTags([...rows.flatMap(r=>r.tags),...doc.pieces.flatMap(p=>p.tags||[])])
    .filter(tag=>!/^#?(?:entry|post|blog post|essay|video essays?|demo|demonstration|reel \/ short)$/i.test(tag)).sort((a,b)=>a.localeCompare(b));
  const origins=new Map();
  for(const row of rows) {
    if(isPiece(row))continue;
    const target=row.pieceId||matches.get(row.id)?.pieceId;
    if(target)origins.set(target,[...(origins.get(target)||[]),row.id]);
  }
  const terms=r=>[r.id,r.pieceId,isPiece(r)?origins.get(r.pieceId)?.join(' '):'',r.title,r.desc,r.corePreview,r.excerpt,r.editorNote,r.entryId,r.body,...r.formats,r.section,describe(r),source.get(r.id)?.originalTitle,...(old.get(r.legacyId)?.notes||[]).flat(),...r.tags].join(' ').toLowerCase();
  const key=new Map(rows.map(r=>[r.id,terms(r)]));
  const labels={entry:'Entry',essay:'Essay',post:'Post'};
  const formatOptions=[...Object.values(labels),...mediaFormats];
  const formatsById=new Map(rows.map(r=>[r.id,writingFormats(r)]));
  if(!formatOptions.includes(ui.format))ui.format='';
  const screen=$('#main');
  screen.innerHTML=`<div class="library ${ui.edit?'editing':''}">
    <section class="lib-index">
      <div class="lib-head"><h2>Writing</h2>${button('new','+ Entry','alt')}${button('new-core','+ Core','alt')}</div>
      <div class="lib-head lib-transfers">${button('import','Import JSON')}${button('template','Template')}${button('json-help','Paste / key')}${button('backup','Backup')}
        <input hidden type="file" accept=".json,application/json" aria-label="Writing changes in JSON" id="lib-import-file">
      </div>
      <input type="search" id="lib-find" placeholder="Search titles, text, tags or IDs" aria-label="Search all writing" value="${h(ui.q)}">
      <div class="lib-grid">
        <select aria-label="Source" id="lib-set"><option value="all">All writing</option><option value="original">${plan.sources.length} originals</option><option value="pieces">${doc.pieces.length} pieces</option><option value="companions">${plan.companions.length} linked treatments</option><option value="both">Originals + treatments</option><option value="core">Core in reader order</option><option value="all-entries">All entries</option><option value="entries-unplaced">${rows.filter(entriesAndUnplaced).length} entries + unplaced</option><option value="entries">Visible entries in reader order</option></select>
        <select aria-label="Destination filter" id="lib-dest">${opts(destinations,ui.dest,'All destinations')}</select>
        <select aria-label="Format filter" id="lib-format">${opts(formatOptions,ui.format,'All formats')}</select>
        <select aria-label="Topic filter" id="lib-tag">${opts(tags,ui.tag,'All tags')}</select>
      </div>
      <details class="lib-refine" ${ui.refine?'open':''}><summary>More filters &amp; sorting</summary><div class="lib-grid">
        <select aria-label="Visibility filter" id="lib-mode">${opts([...new Set(Object.values(modes).flat())],ui.mode,'All visibility')}</select>
        <select aria-label="Section filter" id="lib-section">${opts(M.sections,ui.section,'All sections')}</select>
        <select aria-label="Sort inventory" id="lib-sort"><option value="source">Source order</option><option value="reader">Reader order</option><option value="title">Title A–Z</option></select>
      </div></details>
      <div class="lib-head lib-quick">${button('core-list','Core order')}${button('entry-list','Entries')}${button('intro','Entries intro')}${button('colors','Colors')}</div>
      <div class="lib-head"><span id="lib-count" role="status"></span>${button('reset','Reset')}${button('select','Select results')}</div>
      <div id="lib-batch" hidden><div class="row"><b id="lib-size"></b>${button('batch-tag','Add tags')}${button('batch-section','Move')}${button('batch-show','Title only')}${button('batch-hide','Hide')}${button('none','Clear')}</div></div>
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
    const count=ui.selected.size||filtered.length;
    $('#lib-template').disabled=!count;
    $('#lib-template').title='Export IDs and titles for '+count+(ui.selected.size?' selected items':' search results');
  }
  const entrySort=(a,b)=>M.sections.indexOf(a.section)-M.sections.indexOf(b.section)||(a.order||Infinity)-(b.order||Infinity);
  const scope=r=>({
    all:true,original:source.has(r.id),pieces:isPiece(r),both:!isPiece(r)&&!isEntry(r),companions:!isPiece(r)&&!isEntry(r)&&!source.has(r.id),
    core:isPiece(r)&&r.preview===LIVE,'all-entries':r.destination===INV,'entries-unplaced':entriesAndUnplaced(r),entries:shown(r)
  })[ui.set];
  function draw() {
    const words=ui.q.toLowerCase().trim().split(/\s+/);
    filtered=rows.filter(r=>scope(r)&&(!ui.dest||ui.dest===r.destination)&&
      (!ui.format||formatsById.get(r.id).includes(ui.format))&&
      (!ui.mode||ui.mode===r.preview)&&(!ui.section||ui.section===r.section)&&(!ui.tag||r.tags.some(t=>t.toLowerCase()===ui.tag.toLowerCase()))&&
      words.every(w=>key.get(r.id).includes(w)));
    if(ui.set==='core')filtered.sort((a,b)=>coreOrder.get(a.pieceId)-coreOrder.get(b.pieceId));
    else if(ui.set==='entries')filtered.sort(entrySort);
    else if (ui.sort==='title')filtered.sort((a,b)=>a.title.localeCompare(b.title));
    else if (ui.sort==='reader')filtered.sort((a,b)=>destinations.indexOf(a.destination)-destinations.indexOf(b.destination) ||
      M.sections.indexOf(a.section)-M.sections.indexOf(b.section) || (a.order||Infinity)-(b.order||Infinity));
    $('#lib-core-list').classList.toggle('active',ui.set==='core');
    const entries=ui.set==='entries'||ui.set==='all-entries'||ui.dest===INV;
    $('#lib-entry-list').classList.toggle('active',entries);
    const visible=entries?filtered.filter(shown).length:0;
    $('#lib-count').textContent=entries?`${filtered.length} total · ${visible} visible · ${filtered.length-visible} hidden`:filtered.length+' matches';
    const ordered=ui.set==='core'||ui.set==='entries';
    if(ordered)$('#lib-count').textContent+=ui.set==='core'?' · Drag to reorder':' · Drag within a section';
    list.innerHTML=filtered.map(r=>`<div class="lib-row"><input type="checkbox" data-select="${h(r.id)}" aria-label="Select ${h(r.title)}" ${ui.selected.has(r.id)?'checked':''}>
      <button draggable="${ordered}" class="item ${ui.id===r.id?'on':''}" data-id="${h(r.id)}"><span>${h(r.title)}</span><small class="meta">${isPiece(r)?'Piece':isEntry(r)?'Entry':h(r.id)} · <span class="${shown(r)||r.preview===LIVE?'acc2':''}">${h(describe(r))}</span>${isPiece(r)||r.destination===INV?' · '+h(formatsById.get(r.id).join(' + ')):''}</small></button></div>`).join('')||'<p class="dim">No matches. Try resetting the filters.</p>';
    batchCount();
  }
  list.onclick=e=>{
    const el=e.target.closest('button[data-id]');
    if (el) select(el.dataset.id);
    const id=e.target.dataset.select;
    if (id) { if(e.target.checked)ui.selected.add(id);else ui.selected.delete(id);batchCount(); }
  };
  // Dropping moves the selected item to the target's actual reader position,
  // including when the search filter leaves some siblings out of view.
  let dragging,over;
  function clearDrop(){
    over?.classList.remove('lib-drop');
    over=null;
  }
  list.ondragstart=e=>{
    const button=e.target.closest('button[draggable=true]');
    if(!button)return;
    if(dirty||S.saving){e.preventDefault();notice('Save your open item before reordering.',true);return;}
    dragging=byId.get(button.dataset.id);
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('application/x-blawg-row',dragging.id);
  };
  list.ondragover=e=>{
    if(!dragging)return;
    const button=e.target.closest('button[draggable=true]'), target=byId.get(button?.dataset.id);
    clearDrop();
    if(!target||target===dragging||dragging.section!==target.section)return;
    e.preventDefault();e.dataTransfer.dropEffect='move';
    over=button;over.classList.add('lib-drop');
  };
  list.ondragend=()=>{dragging=null;clearDrop();};
  list.ondrop=async e=>{
    if(!dragging||!over||dirty||S.saving)return;
    e.preventDefault();
    const row=dragging,target=byId.get(over.dataset.id);
    dragging=null;clearDrop();
    const piece=isPiece(row),kind=piece?'piece':'investigation', field=piece?'coreOrder':'order';
    const idOf=item=>piece?item.pieceId:item.entryId, id=idOf(row);
    const position=siblings(doc,kind,row.section).findIndex(r=>r.id===idOf(target))+1;
    if(!position)return;
    const ops=[{op:'update',kind,id,set:{[field]:position}},...positioningOps(doc,kind,id,position,row.section)];
    if(await addOps(ops,{},plan)){
      ui.top=list.scrollTop;
      go('inventory');notice('Saved reader order privately.');
    }
  };
  list.onscroll=()=>{ui.top=list.scrollTop;};
  const filters=['set','dest','format','mode','section','tag','sort'];
  for(const k of filters){
    const input=$('#lib-'+k);input.value=ui[k];
    input.onchange=()=>{ui[k]=input.value;draw();list.scrollTop=0;};
  }
  $('#lib-find').oninput=e=>{ui.q=e.target.value;draw();list.scrollTop=0;};
  $('.lib-refine').ontoggle=e=>{ui.refine=e.target.open;};
  function compose(coreMode){
    if(!safe())return;
    ui.newCore=coreMode;select(newItem,true);
    $('#lib-title').focus();
  }
  $('#lib-new').onclick=()=>compose(false);
  $('#lib-new-core').onclick=()=>compose(true);
  $('#lib-intro').onclick=()=>{if(!safe())return;dirty=false;S.inv={id:'intro:',q:'',section:'',edit:true};go('investigations');};
  function resetFilters(overrides){
    Object.assign(ui,defaults,overrides);
    $('#lib-find').value='';for (const k of filters)$('#lib-'+k).value=ui[k];
    draw();list.scrollTop=0;
  }
  $('#lib-reset').onclick=()=>resetFilters();
  $('#lib-core-list').onclick=()=>resetFilters({set:'core',format:ui.format});
  $('#lib-entry-list').onclick=()=>resetFilters({set:'all-entries',format:ui.format});
  $('#lib-select').onclick=()=>{filtered.forEach(r=>ui.selected.add(r.id));draw();};
  $('#lib-none').onclick=()=>{ui.selected.clear();draw();};
  $('#lib-template').onclick=()=>{
    const records=ui.selected.size?[...ui.selected].map(id=>byId.get(id)).filter(Boolean):filtered;
    if(!records.length)return;
    download(exportTemplate(records),'BLAWG-writing-template.json');
    notice('Exported '+records.length+(records.length===1?' ID and title.':' IDs and titles.')+' Keep this template private.');
  };
  const cancel={label:'Cancel',value:false,cls:'ghost'};
  $('#lib-colors').onclick=async()=>{
    if (dirty || S.saving) return notice('Save this item before changing reader colors.',true);
    const themes={dark:'Dark',paper:'Light'};
    const labels={tagColors:'Tags',formatColors:'Formats'};
    const defaults=M.READER_COLORS;
    const site=work().site, review=S.review;
    const result=modal(`<section class="lib-json lib-palette"><h2>Reader colors</h2>
      <p>These colors apply to all of Core Collections and Entries. Each theme has its own pair.</p>
      ${Object.entries(themes).map(([mode,name])=>`<fieldset><legend>${name}</legend>
        <div class="lib-sample lib-sample-${mode}"><b>How do you find a sound?</b>
          <div><span data-sample="formatColors">Video essay</span> <span data-sample="tagColors">#Music &nbsp;#Software</span></div>
        </div>
        <div class="lib-color-grid">${Object.entries(labels).map(([field,label])=>{
          const id='lib-'+mode+'-'+field;
          const val=site[field]?.[mode]||defaults[field][mode];
          return `<div><label for="${id}">${label}</label><div class="lib-color-pair">
            <input type="color" id="${id}-picker" aria-label="${name} ${label} color" value="${h(val)}">
            <input type="text" id="${id}" aria-label="${name} ${label} hex" maxlength="7" value="${h(val)}" autocomplete="off">
          </div></div>`;
        }).join('')}</div></fieldset>`).join('')}
      <p id="lib-color-message" role="status"></p>
      <button class="ghost" type="button" id="lib-color-defaults">Restore defaults</button>
      </section>`,[cancel,{label:'Save colors',value:true}]);
    const fields=[], colors={tagColors:{},formatColors:{}};
    const save=$('#modal-buttons button:last-child');
    function preview(){
      let invalid=false;
      const warnings=[];
      for(const {mode,field,box,picker,sample} of fields) {
        let value=box.value.trim().replace(/^#/,'');
        if(/^[a-f0-9]{3}$/i.test(value))value=value.replace(/./g,'$&$&');
        const valid=/^[a-f0-9]{6}$/i.test(value);
        box.setAttribute('aria-invalid',String(!valid));
        if(!valid){invalid=true; continue;}
        const hex='#'+value.toLowerCase();
        picker.value=hex; sample.style.color=hex; colors[field][mode]=hex;
        const warning=contrastWarning(hex,mode==='paper'?'light':'dark');
        if(warning)warnings.push(warning);
      }
      save.disabled=invalid;
      $('#lib-color-message').textContent=invalid?'Use three or six hex digits, such as #FF7733.':warnings.join(' ');
    }
    for(const mode in themes)for(const field in labels){
      const id='#lib-'+mode+'-'+field,box=$(id),picker=$(id+'-picker');
      const sample=$('.lib-sample-'+mode+' [data-sample="'+field+'"]');
      fields.push({box,picker,sample,field,mode});
      box.oninput=preview;
      picker.oninput=()=>{box.value=picker.value;preview();};
    }
    $('#lib-color-defaults').onclick=()=>{
      for(const {mode,field,box} of fields)box.value=defaults[field][mode];
      preview();
    };
    preview();
    if(!await result)return;
    if(!panel.isConnected||dirty||S.saving||S.review!==review)return notice('Writing changed. Reopen Colors to review the latest settings.',true);
    const set={};
    for(const field in labels){
      const same=pair=>Object.keys(themes).every(mode=>pair?.[mode]?.toLowerCase()===colors[field][mode]);
      if(!same(site[field]||defaults[field]))set[field]=same(defaults[field])?null:colors[field];
    }
    if(!Object.keys(set).length)return;
    if(await addOps([{op:'update',kind:'site',set}]))notice(S.review.hosted?'Colors saved privately. Publish to change the public reader.':'Colors saved locally. Refresh the reader on this server to see them.');
  };
  const jsonKey=`<p>Download <strong>Template</strong> for selected items, or for all search results if nothing is selected. Include each ID once and send only changed fields. Keep backups and the inventory private. The copy button can include selected titles and IDs.</p>
    <pre>${h(JSON.stringify({items:[{id:'B001',visibility:'preview',preview:'A short introduction.'},{id:'B002',destination:'entry',visibility:'title',formats:['Video essay'],tags:['Music']}]},null,2))}</pre>
    <p>Use <code>hidden</code>, <code>title</code>, <code>preview</code> or <code>full</code> for visibility. Use <code>preview</code> for the excerpt and <code>body</code> for the full Markdown. Adding text alone keeps the current visibility. New items start hidden.</p>
    <p>Use <code>append</code> to add paragraphs without replacing the body. Remove an already applied passage before retrying. <code>addTags</code> and <code>removeTags</code> change individual tags. Use <code>tags</code> alone for a complete replacement.</p>
    <p>Set <code>type</code> to Entry, Essay or Post. Use <code>formats</code> for Video essay, Demo or Reel / Short. For example, <code>["Video essay"]</code> replaces the media list and <code>[]</code> clears it. Leave it out to keep current formats. Tags are subjects like Music or Poker.</p>
    <p>Supply <code>video</code> or <code>demo</code> URLs when available. Use a list of existing piece IDs for <code>links</code>. Attachments require Full entry. Write approved preview links directly in the preview Markdown.</p>
    <p>Set <code>section</code> by name and <code>order</code> by position, starting at 1 in the visible list. Use distinct positions within a section. To create a new item, omit <code>id</code> and give it a <code>title</code>.</p>
    <p>Set <code>destination</code> to <code>entry</code> to put an idea in Entries or <code>core</code> to create or edit a Core piece. Core pieces can be hidden or full.</p>
    <pre>${h(JSON.stringify({items:[{id:'B157',destination:'core',type:'Essay',visibility:'hidden',body:'Draft text.'}]},null,2))}</pre>`;
  const canImport=()=>{
    if(!panel.isConnected||S.saving)return false;
    if(dirty){notice('Save your current edit before importing JSON.',true);return false;}
    return true;
  };
  function importReview(changes) {
    const value=v=>v===undefined?'—':h(typeof v==='object'?JSON.stringify(v):String(v));
    function field({label,status,from,to,publicValue}) {
      const audience=['Newly public','Public update'].includes(status)?'<mark>'+status+'</mark>':h(status);
      const warning=typeof to==='string'?contrastWarnings(to).join(' '):'';
      return '<div class="lib-delta"><b>'+h(label)+'</b> · '+audience+
        '<div><small>Before</small><span>'+value(from)+'</span></div>'+
        '<div><small>After</small><span>'+value(to)+'</span></div>'+
        (publicValue!==undefined?'<div><small>Reader</small><span>'+value(publicValue)+'</span></div>':'')+
        (warning?'<span class="md-warning">'+h(warning)+'</span>':'')+'</div>';
    }
    return changes.review.map(r=>'<li><strong>'+h(r.title)+'</strong> <code>'+h(r.id)+'</code>'+
      r.fields.map(field).join('')+'</li>').join('');
  }
  async function importJSON(source,paste=false){
    if(!canImport())return;
    const review=S.review, revision=review.revision;
    const current=()=>panel.isConnected && !dirty && !S.saving && S.review===review && review.revision===revision;
    let raw='';
    try{
      raw=typeof source==='string'?source:await source.text();
      if(!current())return;
      const input=JSON.parse(raw.replace(/^\uFEFF/,''));
      const changes=await prepareImport(plan,doc,input,S.files);
      if(!current())return;
      const count=changes.review.length;
      if(!count){notice('No changes in this JSON.');return;}
      const result=await modal(`<section class="lib-json"><h2>Review ${count} ${count===1?'change':'changes'}</h2>
          <p>${S.review.hosted?'Apply saves these edits privately on this device. Publishing is separate.':'Apply saves these edits to your local working copy. The local reader updates immediately.'}</p>
          <p>Highlighted fields will be visible to readers if you publish.</p>
          <ol>${importReview(changes)}</ol></section>`,
        [paste?{label:'Back to JSON',value:'edit',cls:'ghost'}:cancel,{label:S.review.hosted?'Apply privately':'Apply locally',value:true}]);
      if(result==='edit')return pasteJSON(raw);
      if(!result)return;
      if(!current()){
        if(panel.isConnected)notice('Writing changed during review. Import the file again to compare the latest edits.',true);
        return;
      }
      screen.inert=true;
      try{
        if(!await addOps(changes.ops,{},changes.plan))return;
        ui.selected.clear();
        go('inventory');
        notice('Applied '+count+' '+(count===1?'change':'changes')+' to Writing. Nothing published.');
      }finally{screen.inert=false;}
    }catch(err){
      if(!panel.isConnected)return;
      const message=err instanceof SyntaxError?'Invalid JSON. '+err.message:err.message;
      if(paste)return pasteJSON(raw,message);
      await modal(`<section class="lib-json"><h2>Nothing imported</h2><p class="errbox">${h(message)}</p></section>`,[{label:'Close',value:0}]);
    }
  }
  async function pasteJSON(raw='',error=''){
    if(!canImport())return;
    const selected=exportTemplate([...ui.selected].map(id=>byId.get(id)).filter(Boolean));
    const guide=new URL('./BLAWG-Writing.md',import.meta.url);
    const pending=modal(`<section class="lib-json"><h2>Paste JSON</h2>
      <div class="lib-head lib-guide"><button type="button" class="ghost" id="lib-copy-guide" disabled>Copy instructions for GPT / Claude</button>
        <a href="${h(guide.href)}" download="BLAWG-Writing.md">Download</a></div>
      ${selected.items.length?`<label class="lib-share"><input type="checkbox" id="lib-guide-selection"> Include ${selected.items.length} selected IDs and titles</label>`:''}
      <div id="lib-copy-status" role="status" class="dim"></div>
      <textarea id="lib-manual-copy" hidden readonly aria-label="Writing instructions"></textarea>
      ${error?'<p class="errbox">'+h(error)+'</p>':''}
      <textarea id="lib-paste" aria-label="Writing JSON" rows="7" spellcheck="false" placeholder='{"items":[]}'>${h(raw)}</textarea>
      <details ${raw?'':'open'}><summary>JSON key and example</summary>${jsonKey}</details></section>`,
      [cancel,{label:'Review changes',value:true}]);
    const text=$('#lib-paste'),copy=$('#lib-copy-guide'),status=$('#lib-copy-status');
    const include=$('#lib-guide-selection'),manual=$('#lib-manual-copy');
    fetch(guide,{cache:'no-cache'}).then(res=>{
      if(!res.ok)throw Error();
      return res.text();
    }).then(instructions=>{
      copy.disabled=false;
      copy.onclick=async()=>{
        const attach=include?.checked;
        const value=instructions+(attach?'\n\n## Selected writing IDs and titles\n\n'+JSON.stringify(selected,null,2):'');
        try{
          await navigator.clipboard.writeText(value);
          status.textContent=attach?'Copied with selected IDs and titles.':'Copied instructions only. Paste them into your writing chat.';
        }catch{
          manual.hidden=false;manual.value=value;manual.focus();manual.select();
          status.textContent='Copy the selected instructions below.';
        }
      };
    }).catch(()=>{status.textContent='Could not load the instructions. Try Download.';});
    if(include)include.onchange=()=>{manual.hidden=true;manual.value='';status.textContent='';};
    text.focus();
    const inspect=await pending;
    const value=text.value;
    manual.value='';text.value='';text.textContent='';
    if(inspect)await importJSON(value,true);
  }
  $('#lib-json-help').onclick=()=>pasteJSON();
  const jsonFile=$('#lib-import-file');
  $('#lib-import').onclick=()=>{if(canImport())jsonFile.click();};
  jsonFile.onchange=()=>{
    const file=jsonFile.files[0];
    jsonFile.value='';
    if(file)void importJSON(file);
  };
  $('#lib-backup').onclick=()=>{
    if (dirty || S.saving) return notice('Save this item first, then make a backup.',true);
    if(S.review.hosted||S.snap.transfer) {
        if(!confirm('This backup contains your private writing in plain text. Store it somewhere private.')) return;
        try { download(api.backup(),'BLAWG-private-writing.json'); return; }
        catch(err) {notice(err.message,true); if(S.review.hosted)return;}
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
    const message={show:'Show titles only and keep the writing private',hide:'Hide placements',tag:'Add tags to',section:'Move entries'}[action];
    if (['section','show'].includes(action)&&records.some(r=>r.destination!==INV))return notice('Select only entries for this action.',true);
    if (action==='hide'&&records.some(r=>r.destination!==INV))return notice('Hide is for entries. Open a piece to change its visibility.',true);
    if(await modal(`<h2>${message} · ${records.length} selected</h2>${extra}<p>Applies to the entire selection, including records outside this filter.</p>`,
      [{label:'Cancel',value:0,cls:'ghost'},{label:'Apply locally',value:1}])!==1)return;
    const value=$('#batch-value')?.value.trim();
    if(extra&&!value)return;
    await commit(records.map(r=>({id:r.id,set:action==='tag'?{tags:[...r.tags,...value.split(',')]}:action==='section'?{section:value}:{preview:action==='show'?OPEN:HIDDEN}})));
  }
  for (const action of ['tag','section','show','hide'])$('#lib-batch-'+action).onclick=()=>batch(action);
  draw();list.scrollTop=ui.top;
  if(linked){
    const current=list.querySelector('.item.on');
    if(current)list.scrollTop=Math.max(0,current.offsetTop-list.offsetTop-list.clientHeight/3);
  }
  const r=ui.id===newItem?{...blank(),destination:ui.newCore?CORE:INV}:byId.get(ui.id), src=source.get(r.id), legacy=old.get(r.legacyId), match=matches.get(r.id);
  const links=M.clone(r.links), choices=rows.filter(a=>!isEntry(a)&&a.destination===INV&&a.id!==r.id);
  const relatives=rows.filter(a=>a.id!==r.id&&(a.insideId===r.id||r.insideId===a.id||a.sourceIds.some(x=>r.sourceIds.includes(x))));
  const nativeId=r.entryId&&M.investigation(doc,r.entryId)?.id;
  const privateRow=!isPiece(r)&&!isEntry(r)&&r.id!==newItem;
  const rank=r.destination===INV?siblings(doc,'investigation',r.section).findIndex(e=>e.id===r.entryId)+1:0;
  const titleOf=id=>M.piece(doc,id)?.title||id;
  const associated=M.piece(doc,r.pieceId);
  const registered=M.piece(doc,match?.pieceId);
  const possible=doc.pieces.slice().sort((a,b)=>a.title.localeCompare(b.title));
  const eligible=privateRow?destinations:[INV,CORE];
  const markDirty=()=>{dirty=true;$('#save-state').textContent='Unsaved edit';};
  const startType=pieceFormats.find(f=>r.formats.includes(f))||(r.formats.includes('Demo')?'Demonstration':'Blog post');
  // Start Core sources on their registered seed. A manuscript with its own
  // text or publication history still requires an explicit choice.
  const reuseSeed=r.destination===CORE&&registered?.state==='seed'&&!registered.bodyText?.trim();
  const initial=associated?.id||(reuseSeed?registered.id:'');
  const introItem=r.id===plan.meta.introSourceId;
  const fmt=mediaFormats;
  const type=writingType(r);
  const coreTypes={Note:'Entry',Essay:'Essay','Blog post':'Post','Video essay':'Video essay',Demonstration:'Demo'};
  panel.innerHTML=`<div class="lib-head lib-actions">
      ${button('back','← Browse')}<span class="acc2">${isPiece(r)?'Piece':isEntry(r)?'Entry':r.id===newItem?'New':h(r.id)}</span><span class="grow"></span>
      ${button('preview','Preview','alt')}${button('save','Save','primary')}${button('next','Save + next')}
    </div>
    <label>Title<input id="lib-title" value="${h(r.title)}" placeholder="Untitled"></label>
    <div class="lib-grid lib-placement">
      <label>Destination<select id="lib-place">${opts(eligible,r.destination).replace('>Investigations<','>Entries<')}</select></label>
      <label>Visibility<select id="lib-visibility"></select></label>
      <label id="lib-sec-box">Section<select id="lib-sec">${opts(M.sections,r.section)}</select></label>
      <label id="lib-text-format-box">Writing format<select id="lib-text-format">${Object.entries(labels).map(([key,name])=>`<option value="${key}" ${type===key?'selected':''}>${name}</option>`).join('')}</select></label>
      <label id="lib-type-box">Format<select id="lib-type">${Object.entries(coreTypes).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select></label>
      <label id="lib-order-box"><span id="lib-order-label">Position</span><span class="lib-position">${button('up','↑')}${button('down','↓')}<input aria-label="Reader position" id="lib-order" type="number" min="1" step="1" placeholder="Last"></span></label>
    </div>
    <label id="lib-parent-box">Include inside<select id="lib-parent"><option value="">Choose an entry</option>${choices.map(a=>`<option value="${h(a.id)}" ${r.insideId===a.id?'selected':''}>${h(a.title)}</option>`).join('')}</select></label>
    <div id="lib-core-box">
      ${button('existing','Find an existing piece or draft')}
      <label id="lib-manuscript">Manuscript<select id="lib-core"><option value="">Create from this text</option>${possible.map(p=>`<option value="${h(p.id)}" ${initial===p.id?'selected':''}>${h(p.title)} · ${p.state}</option>`).join('')}</select></label>
      <label id="lib-keep-link"><input type="checkbox" id="lib-also-link" checked> Link the piece from the existing entry when available</label>
    </div>
    <p id="lib-context" class="dim"></p>
    ${button('candidate','Use existing piece')}
    <div id="lib-formats-box" class="lib-extra">
      <div id="lib-media-title">Media formats</div>
      <div class="lib-formats" role="group" aria-labelledby="lib-media-title">${fmt.map(f=>`<label><input type="checkbox" value="${h(f)}" ${r.formats.includes(f)?'checked':''}> ${h(f)}</label>`).join('')}</div>
    </div>
    <label>Topic tags<input id="lib-tags" value="${h(r.tags.join(', '))}" placeholder="Music, Software, Philosophy"></label>
    <div id="lib-excerpt">
      <div class="lib-head"><span>Core preview</span>${button('excerpt-use','Use selected text')}${button('excerpt-auto','Use opening')}${button('desc-link','Link')}</div>
      <textarea aria-label="Core preview" id="lib-desc" rows="4" placeholder="Leave blank to show the opening paragraphs, or write a custom preview here."></textarea>
      <div class="lib-head lib-picture"><span id="lib-img-info"></span>${button('cover','Preview picture')}${button('clear-cover','Remove picture')}<input hidden type="file" id="lib-file" accept=".png,.jpg,.jpeg,image/png,image/jpeg"></div>
    </div>
    <details id="lib-entry-preview" class="lib-extra" ${r.excerpt?'open':''}><summary>Entry preview</summary>
      <textarea rows="3" id="lib-blurb" aria-label="Entry preview" placeholder="Optional preview Markdown. Leave blank to offer Read without an expansion.">${h(r.excerpt||'')}</textarea>
      <p id="lib-preview-hint" class="dim"></p></details>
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
  markdownTools(body,body,desc,field('blurb'));
  takesImages(field('blurb'));
  let picture=null, displayed='', wasCore=null;
  const stashes=new Map();
  const isCore=()=>val('place')===CORE&&!introItem;
  const target=()=>M.piece(doc,val('core'));
  const shortRecord=()=>nativeId&&M.investigation(doc,nativeId);
  function suggestPiece(){
    const title=M.norm(val('title'));
    const found=isCore()&&!target()&&!isPiece(r)&&(doc.pieces.find(p=>title&&M.norm(p.title)===title)||registered);
    const button=field('candidate');
    button.hidden=!found;
    if(found){
      button.dataset.piece=found.id;
      button.textContent='Use existing '+found.state+' · '+found.title;
    }
  }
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
  function chooseCoreType(key){
    // Keep legacy categories intact unless the author explicitly changes the format.
    const select=field('type');
    select.querySelector('option[hidden]')?.remove();
    if(!Object.hasOwn(coreTypes,key)){
      const original=new Option('Post',key);
      original.hidden=true;select.add(original);
    }
    select.value=key;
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
      chooseCoreType(data.type);desc.value=data.desc;picture=data.picture;
    } else if(p) {
      field('title').value=p.title;
      const transfer=p.state==='seed'&&!p.bodyText.trim()?(fromNew||prior||(reuseSeed&&p.id===registered.id?{title:r.title,body:r.body,tags:r.tags.join(', ')}:null)):null;
      body.value=p.locked?'':p.bodyText||transfer?.body||'';
      if(transfer){field('title').value=transfer.title||p.title;}
      field('tags').value=transfer?M.normalizeTags([...(p.tags||[]),...transfer.tags.split(',')]).join(', '):(p.tags?.length?p.tags:r.tags).join(', ');
      const seed=p.state==='seed'&&rows.find(a=>a.destination===CORE&&matches.get(a.id)?.pieceId===p.id);
      const seedType=seed&&pieceFormats.find(type=>seed.formats.includes(type));
      chooseCoreType((fromNew?.type!==startType&&fromNew?.type)||p.type||seedType||startType);
      desc.value=fromNew?.desc||(p.corePreview??p.desc??'');picture=fromNew?.picture||p.img||transfer?.picture||null;
    } else {
      field('title').value=prior?.title??r.title;
      body.value=prior?.body??r.body;
      field('tags').value=prior?.tags??r.tags.join(', ');
      chooseCoreType(startType);
      desc.value='';picture=null;
    }
    displayed=key;wasCore=coreMode;
    field('order').value=data?.order??fromNew?.order??(coreMode?coreOrder.get(p?.id)||'':rank||'');
    body.readOnly=!!p?.locked;
    drawCover();
    return data||fromNew;
  }
  function adjust(reload=false) {
    const dest=val('place'), coreMode=isCore(), p=coreMode&&target();
    if(reload) {
      const data=wasCore!==coreMode||coreMode?loadFields(coreMode):null;
      const visibility=coreMode?(data?.visibility||(p&&M.isPieceVisible(doc,p)?LIVE:HIDDEN)):
        dest===r.destination?(data?.visibility||r.preview):modes[dest][0];
      field('visibility').innerHTML=modes[dest].map(s=>{
        const label=coreMode?(s===LIVE?'Show in Core':'Private draft'):s===LIVE?'Pinned above writing':s===OPEN?'Title only':s;
        return `<option value="${h(s)}" ${s===visibility?'selected':''}>${h(label)}</option>`;
      }).join('');
    }
    field('visibility').disabled=dest===CORE&&introItem;
    field('sec-box').hidden=dest!==INV;
    field('type-box').hidden=!coreMode;
    field('entry-preview').hidden=field('text-format-box').hidden=dest!==INV;
    field('order-box').hidden=!coreMode&&(dest!==INV||val('visibility')===HIDDEN);
    field('parent-box').hidden=dest!==INSIDE;
    field('core-box').hidden=!coreMode;
    field('manuscript').hidden=isPiece(r);
    field('existing').hidden=isPiece(r);
    field('keep-link').hidden=!shortRecord()||shortRecord().question||shortRecord().previewOnly||shortRecord().links.some(l=>l.id===val('core'));
    field('piece').hidden=!p;
    field('formats-box').hidden=dest===CORE;
    field('writing').hidden=false;
    field('excerpt').hidden=!coreMode;
    const visibility=val('visibility');
    field('text-label').textContent=coreMode?'Full piece · Markdown':dest===CORE?'Hi · Markdown':dest===INV&&visibility===FULL?'Entry · Markdown':'Private manuscript · Markdown';
    if(dest===INV&&visibility===PREVIEW)field('entry-preview').open=true;
    field('preview-hint').textContent=visibility===PREVIEW?'Only this preview appears under the title. The manuscript below stays private.':visibility===FULL?'Read opens the full text below.':'Your preview stays private.';
    field('blurb').placeholder=visibility===PREVIEW?'Write the preview readers will see when they expand this title.':'Optional preview Markdown. Leave blank to offer Read without an expansion.';
    field('media').hidden=dest!==INV;
    suggestPiece();
    const text={
      [INV]:visibility===OPEN?'Readers see the title, format and tags. Choose Preview only to share an excerpt or Full entry to share the manuscript.':visibility===PREVIEW?'Readers see the title and preview. The full text, attached links and media stay private.':visibility===FULL?'Read opens the full entry. An optional preview adds an expansion.':'The entire entry stays private.',
      [CORE]:introItem?'Hi appears above the table of contents.':p?.locked?'The body of this piece is locked.':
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
    rankText();
  }
  field('place').onchange=()=>adjust(true);field('visibility').onchange=()=>adjust();
  field('core').onchange=()=>adjust(true);
  field('sec').onchange=()=>{field('order').value=val('sec')===r.section?rank||'':'';rankText();};
  for(const [name,offset] of [['up',-1],['down',1]]){
    field(name).setAttribute('aria-label',offset===1?'Move down':'Move up');
    field(name).onclick=()=>{
      const last=Number(field('order').max);
      field('order').value=Math.max(1,Math.min(last,(Number(val('order'))||last)+offset));markDirty();
    };
  }
  field('piece').onclick=()=>leave('pieces',val('core'));
  field('title').addEventListener('input',suggestPiece);
  function usePiece(id){
    field('core').value=id;adjust(true);markDirty();
  }
  field('candidate').onclick=()=>usePiece(field('candidate').dataset.piece);
  field('existing').onclick=async()=>{
    const pending=pickPiece(doc);
    $('#modal-body h2').textContent='Choose a manuscript';
    $('#lp-q').placeholder='Search pieces, drafts and seeds';
    const id=await pending;
    if(id&&panel.isConnected)usePiece(id);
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
      formats:[...r.formats.filter(f=>!fmt.includes(f)),...$$('.lib-formats input:checked').map(i=>i.value)],editorNote:val('note'),body:body.value,insideId:val('parent')||null};
    if(dest===INV && val('text-format')!==type)set.formats=withWritingType(set.formats,val('text-format'));
    if(dest===INV) Object.assign(set,{section:val('sec'),excerpt:val('blurb'),textFormat:val('text-format'),video:val('video').trim(),demo:val('demo').trim(),links});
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
      // A preview is an in-memory projection. Leave the saved visibility and pending edits untouched.
      const previewDraft=set.destination===INV && set.preview===HIDDEN && set.title.trim() &&
        (set.body.trim() || set.video || set.demo || set.links.some(l=>M.isPieceVisible(doc,M.piece(doc,l.id))));
      if(previewDraft)set.preview=FULL;
      let result,trial;
      if(!coreMode) {
        result=previewDraft?entrySave(plan,doc,r,set):pending();
        trial=M.applyOps(doc,result.ops,S.files);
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
        const page=M.publicInvestigations(publicDoc(S.base,trial.doc));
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

