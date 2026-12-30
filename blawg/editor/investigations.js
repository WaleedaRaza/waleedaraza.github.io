import * as M from './model.js';
import { publicDoc } from './private-publish.js';
import { markdownTools } from './markdown-tools.js';

const plans = { post:'Blog post', essay:'Essay', video:'Video essay', short:'Reel / Short', demo:'Demonstration' };
const ordered = (a,b) => M.sections.indexOf(a.section) - M.sections.indexOf(b.section) || a.order - b.order;
const normalized = s => M.norm(s).replace(/[^a-z0-9]/g,'');

export function investigationsEditor(api) {
  const { $, $$, h, S, work, go, addOps, notice, pickPiece, modal, insertImage, takesImages, insertTable, previewImages } = api;
  const doc = work(), board = doc.investigations || { intro:'', entries:[] };
  const list = board.entries.slice().sort(ordered);
  const state = S.inv ||= { id:list[0]?.id, section:'', q:'', top:0 };
  const options = (selected, all=false) => (all ? '<option value="">All sections</option>' : '') +
    M.sections.map(s => `<option ${s === selected ? 'selected' : ''}>${h(s)}</option>`).join('');
  $('#main').innerHTML = `<div class="split i-work">
    <section class="i-library">
      <div class="row"><button id="iv-new" class="primary">+ Entry</button><button id="iv-intro" class="ghost">Entries intro</button></div>
      <input type="search" id="iv-find" aria-label="Find an entry" placeholder="Find an entry" value="${h(state.q)}">
      <select id="iv-filter" aria-label="Filter entries">${options(state.section,true)}</select>
      <div class="list" id="iv-list"></div>
    </section>
    <section id="iv-form"></section>
  </div>`;
  const library = $('#iv-list'), form = $('#iv-form');
  function drawList() {
    let section;
    library.innerHTML = list.filter(e => (!state.section || e.section === state.section) &&
      M.norm([e.title, e.body, e.id, ...(e.tags || [])].join(' ')).includes(M.norm(state.q))).map(e => {
      const heading = section !== e.section ? `<div class="i-section">${h(e.section)}</div>` : '';
      section = e.section;
      return heading + `<button class="item ${e.id === state.id ? 'on' : ''}" data-id="${h(e.id)}">${h(e.title)}${e.state === 'draft' ? ' <small>draft</small>' : e.question ? ' <small>open</small>' : ''}</button>`;
    }).join('') || '<p class="dim">No matching entries.</p>';
    for (const b of $$('.item',library)) b.onclick = () => open(b.dataset.id);
  }
  drawList(); library.scrollTop = state.top;
  library.onscroll = () => { state.top = library.scrollTop; };
  $('#iv-find').oninput = e => { state.q = e.target.value; drawList(); };
  $('#iv-filter').onchange = e => { state.section = e.target.value; drawList(); };
  $('#iv-new').onclick = () => open('new:');
  $('#iv-intro').onclick = () => open('intro:');
  const mobile = matchMedia('(max-width: 860px)').matches;
  const isIntro = state.id === 'intro:';
  const current = M.investigation(doc, state.id);
  const row = current || { title:'', body:'', section:state.section || state.last || M.sections[0],
    state:'draft', planned:[], links:[], video:'', demo:'' };
  const links = M.clone(row.links);
  let changed = false;
  const safeToLeave = () => !changed || confirm('Discard the edits in this form? Staged changes will stay.');
  S.beforeGo = safeToLeave;
  S.invDirty = () => changed;
  function open(id, force=false) {
    if (!force && !safeToLeave()) return;
    changed = false; state.id = id;
    state.edit = true; go('investigations');
    if (mobile) $('#iv-form').scrollIntoView();
  }
  function bar() {
    return `<div class="i-tools">
      <button id="iv-pic">Picture</button><button id="iv-table">Table</button>
      <button id="iv-piece">Piece link</button><button id="iv-url">Web link</button>
    </div>`;
  }
  form.innerHTML = `<div class="row i-actions">
    <button id="iv-browse" class="ghost">← Browse</button>
    <h2>${isIntro ? 'Entries introduction' : current ? h(current.id) : 'New entry'}</h2>
    <button id="iv-preview" class="alt">Preview</button>
    <button id="iv-save" class="primary" title="Ctrl / Cmd + Enter">${S.review?'Save':'Stage'}</button>
    ${!isIntro ? `<button id="iv-next" title="Ctrl / Cmd + Shift + Enter">${S.review?'Save + new':'Stage + new'}</button>` : ''}
    </div>
    ${isIntro ? '' : `<label>Title<input id="iv-title" value="${h(row.title)}" placeholder="Title" autocomplete="off"></label>
      <div class="i-pair"><label>Tags<input id="iv-tags" placeholder="Comma-separated" value="${h((row.tags || []).join(', '))}"></label>
        <label><input type="checkbox" id="iv-question" ${row.question?'checked':''}> Open question (title only)</label></div>
      <details id="iv-blurb-box" ${row.excerpt?'open':''}><summary>Entry preview</summary>
        <textarea id="iv-blurb" rows="3" aria-label="Entry preview" placeholder="Optional Markdown. Leave blank to show the entry itself.">${h(row.excerpt||'')}</textarea></details>
      <label>Text format<select id="iv-text-format"><option value="entry">Entry</option><option value="post" ${row.textFormat==='post'?'selected':''}>Blog post</option><option value="essay" ${row.textFormat==='essay'?'selected':''}>Essay</option></select></label>
      <div class="i-pair"><label>Section<select id="iv-sec">${options(row.section)}</select></label>
        <label>Visibility<select id="iv-state"><option value="draft">Draft · this device</option><option value="live" ${row.state==='live'?'selected':''}>${S.review?.hosted?'Public on publish':S.review?'Visible in local reader':'Public on publish'}</option></select></label></div>`}
    ${bar()}<textarea id="iv-body" aria-label="Markdown" placeholder="Markdown" rows="10">${h(isIntro ? board.intro : row.body)}</textarea>
    ${isIntro ? '' : `<div class="i-plans"><span>Planned</span>${Object.entries(plans).map(([f,label]) => `<label><input type="checkbox" value="${f}" ${row.planned.includes(f)?'checked':''}> ${label}</label>`).join('')}</div>
      <div class="i-pair"><label>Video essay<input id="iv-video" type="url" value="${h(row.video)}" placeholder="YouTube URL"></label>
        <label>Demonstration<input id="iv-demo" type="url" value="${h(row.demo)}" placeholder="https://"></label></div>
      <div id="iv-links"></div>
      <div class="row"><button class="alt" id="iv-add">+ Link a piece</button><button class="ghost" id="iv-promote">Develop into a piece</button></div>
      <div id="iv-matches" class="dim"></div>
      ${current ? `<div class="row i-bottom"><span>Position</span>
        <input id="iv-pos" aria-label="Position in section" type="number" min="1"><button class="ghost" id="iv-move">Move</button>
        <button class="ghost" id="iv-up" aria-label="Move up">↑</button><button class="ghost" id="iv-down" aria-label="Move down">↓</button>
        <button class="ghost" id="iv-delete">Delete</button></div>` : ''}`}
    <p class="dim i-hint">${S.review?.hosted ? 'Save keeps your edits private until you review them with Publish.' : S.review ? 'Staged changes are saved locally. Publishing is disabled.' : api.local ? 'Local preview · Staged changes stay in this tab. Export from Import to keep them.' : 'Stage changes here. Review and save them together in Unsaved.'}</p>`;
  $('.i-work').classList.toggle('writing', !!state.edit);
  $('#iv-browse').onclick = () => { if (safeToLeave()) { state.edit = false; changed=false; go('investigations'); } };
  const ta = $('#iv-body');
  if (isIntro) markdownTools(ta,ta);
  else { markdownTools(ta,ta,$('#iv-blurb')); takesImages($('#iv-blurb')); }
  if (!current && !isIntro && state.edit) $('#iv-title').focus();
  function syncQuestion() {
    if (isIntro) return;
    const box = $('#iv-question');
    box.disabled = !!(ta.value.trim() || $('#iv-blurb').value.trim() || links.length || $('#iv-video').value.trim() || $('#iv-demo').value.trim());
    if (box.disabled) box.checked = false;
    $('#iv-blurb-box').hidden = box.checked;
    $('#iv-text-format').parentElement.hidden = box.checked;
    box.parentElement.title = box.disabled ? 'Open questions have no body, links or attached media.' : '';
  }
  form.oninput = () => { changed=true; syncQuestion(); };
  form.onchange = () => { changed=true; };
  ta.addEventListener('input', () => { changed=true; });
  takesImages(ta);
  $('#iv-pic').onclick = () => insertImage(ta);
  $('#iv-table').onclick = () => insertTable(ta);
  function insert(url,label) {
    const selected = ta.value.slice(ta.selectionStart,ta.selectionEnd);
    ta.setRangeText('[' + (selected || label).replace(/[\[\]\n]/g,' ') + '](' + url + ')',ta.selectionStart,ta.selectionEnd,'end');
    changed=true; syncQuestion(); ta.focus();
  }
  $('#iv-piece').onclick = async () => { const id=await pickPiece(doc); if (id) insert('piece:'+id,M.piece(doc,id).title); };
  $('#iv-url').onclick = () => {
    const url = prompt('Link address','https://');
    if (url && /^https?:\/\/[^\s)]+$/.test(url)) insert(url,url);
    else if (url) notice('Enter a complete web address.',true);
  };
  function edits() {
    if (isIntro) return board.intro === ta.value ? [] : [{op:'update',kind:'investigations',set:{intro:ta.value}}];
    syncQuestion();
    const title = $('#iv-title').value.trim(), section = $('#iv-sec').value;
    const set = {title,section,body:ta.value,excerpt:$('#iv-blurb').value,textFormat:$('#iv-question').checked?'entry':$('#iv-text-format').value,state:$('#iv-state').value,links,
      planned:$$('.i-plans input:checked').map(el=>el.value),video:$('#iv-video').value.trim(),demo:$('#iv-demo').value.trim()};
    const tags = $('#iv-tags').value.split(',').map(t=>t.trim()).filter(Boolean);
    if (tags.length || current?.tags) set.tags=tags;
    if ($('#iv-question').checked || current?.question) set.question=$('#iv-question').checked;
    if (section !== current?.section) set.order = Math.max(0,...list.filter(e=>e.section===section).map(e=>e.order)) + 1;
    let id = current?.id;
    if (!id) {
      const base = M.slug(title) || 'entry';
      id = base;
      for (let i=2; M.investigation(doc,id); i++) id=base+'-'+i;
    } else for (const k of Object.keys(set)) if (M.eq(current[k],set[k])) delete set[k];
    return Object.keys(set).length ? [{op:current?'update':'create',kind:'investigation',id,set}] : [];
  }
  function trial(ops) {
    const t = M.applyOps(doc, ops, S.files);
    if (t.errorCount) { notice(t.results.flatMap(r=>r.errors).join(' '),true); return null; }
    return t.doc;
  }
  async function stage(next=false, extra=[]) {
    if (S.saving) return false;
    const ops = edits(), id = current?.id || ops[0]?.id || state.id;
    if (form.inert) return false;
    form.inert=true;
    try { if (!await addOps([...ops,...extra])) return false; } finally { form.inert=false; }
    changed=false;
    if (!isIntro) {
      state.last = $('#iv-sec').value;
      if (state.section && state.section !== state.last) state.section = state.last;
      if (next) state.q = '';
    }
    notice(S.review ? 'Saved locally.' : next ? 'Staged. Ready for the next entry.' : 'Staged for review.');
    open(next ? 'new:' : id,true); return true;
  }
  $('#iv-save').onclick = () => stage();
  if (!isIntro) $('#iv-next').onclick = () => stage(true);
  form.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); stage(!isIntro && e.shiftKey); } };
  $('#iv-preview').onclick = () => {
    const ops=edits(), d=trial(ops);
    if (!d) return;
    const id = isIntro ? null : current?.id || ops[0].id;
    if (id) M.investigation(d,id).state='live';
    let page;
    try { page=M.publicInvestigations(publicDoc(S.base,d)); } catch (err) { notice(err.message,true); return; }
    if (id && !page.entries.some(e=>e.id===id)) return notice('Add text or an available work to preview this entry.',true);
    const dialog=document.createElement('dialog');
    dialog.className='i-preview';
    dialog.innerHTML='<div class="row"><span>Reader preview</span><button class="ghost">Close ×</button></div><iframe title="Reader preview"></iframe>';
    const frame=$('iframe',dialog);
    function ready(e) {
      if (e.source !== frame.contentWindow || e.origin !== location.origin || e.data?.type !== 'blawg:ready') return;
      frame.contentWindow.postMessage({type:'blawg:investigations',page,images:previewImages()},location.origin);
    }
    window.addEventListener('message',ready);
    dialog.onclose=()=>{ window.removeEventListener('message',ready); dialog.remove(); };
    $('button',dialog).onclick=()=>dialog.close();
    frame.src='index.html?inv-preview=1#investigations'+(id?'&entry='+encodeURIComponent(id):'');
    document.body.appendChild(dialog); dialog.showModal();
  };
  if (isIntro) return;
  function renderLinks() {
    syncQuestion();
    const container=$('#iv-links');
    container.innerHTML=links.map(l=>{
      const p=M.piece(doc,l.id);
      const live=M.isPieceVisible(doc,p);
      return `<div class="i-link"><span>${h(p?.title || l.id)}${live?'':' · hidden until published'}</span>
        <input aria-label="Link label" value="${h(l.label)}">
        <select aria-label="Link role">${[['related','Related'],['essay','Essay'],['post','Blog post']].map(([k,v])=>`<option value="${k}" ${k===l.kind?'selected':''}>${v}</option>`).join('')}</select>
        <button class="ghost" aria-label="Remove link">×</button></div>`;
    }).join('');
    $$('.i-link',container).forEach((el,i)=>{
      $('input',el).oninput=e=>{ links[i].label=e.target.value; };
      $('select',el).onchange=e=>{ links[i].kind=e.target.value; };
      $('button',el).onclick=()=>{ links.splice(i,1); changed=true; renderLinks(); };
    });
  }
  function link(id) {
    if (!id || links.some(l=>l.id===id)) return;
    links.push({id,label:M.piece(doc,id).title,kind:'related'}); changed=true; renderLinks();
  }
  renderLinks();
  $('#iv-add').onclick=async()=>link(await pickPiece(doc));
  function matches() {
    const title=normalized($('#iv-title').value);
    if (title.length<5) return [];
    return doc.pieces.filter(p=>{
      const t=normalized(p.title);return t && (t.includes(title) || (t.length>=7 && title.includes(t)));
    });
  }
  function suggest() {
    const near=matches().filter(p=>!links.some(l=>l.id===p.id));
    $('#iv-matches').innerHTML=near.length ? 'Existing pieces · '+near.slice(0,4).map(p=>
      `<button data-id="${h(p.id)}">${h(p.title)} (${p.state})</button>`).join(' ') : '';
    for (const b of $$('#iv-matches button')) b.onclick=()=>{link(b.dataset.id); suggest();};
  }
  $('#iv-title').oninput=suggest; suggest();
  $('#iv-promote').onclick=async()=>{
    const ops=edits(), d=trial(ops);
    if (!d) return;
    const id=current?.id || ops[0].id;
    const e=M.investigation(d,id);
    const seeds=doc.pieces.filter(p=>p.state==='seed' && !p.bodyText.trim() && !p.locked);
    const same=seeds.find(p=>normalized(p.title)===normalized(e.title));
    const recent=matches().filter(p=>!seeds.includes(p));
    const decision=modal(`<h2>Develop into a piece</h2>
      <p>Keep the entry and link the new piece when published. ${S.review?'This draft stays in the local workspace.':'The draft stays encrypted on this device.'}</p>
      ${recent.length?`<p class="acc">Check existing work first · ${recent.map(p=>h(p.title)).join(' / ')}</p>`:''}
      <label>Reuse a seed<select id="iv-target"><option value="">New piece</option>
        ${seeds.map(p=>`<option value="${h(p.id)}" ${same===p?'selected':''}>${h(p.title)}</option>`).join('')}</select></label>
      <label>Piece title<input id="iv-name" value="${h(same?.title || e.title)}"></label>
      <label>Format<select id="iv-kind"><option value="essay">Essay</option><option value="post">Blog post</option></select></label>
      <label>Keep here<select id="iv-keep"><option value="">All text · copy to piece</option>
        ${e.body.trim().split(/\r?\n(?:[ \t]*\r?\n)+/g).slice(1).map((_,i)=>`<option value="${i+1}">First ${i+1} paragraph${i?'s':''} · move the rest</option>`).join('')}</select></label>`,
      [{label:'cancel',value:'cancel',cls:'ghost'}, {label:'Stage draft',value:'make'}]);
    $('#iv-target').onchange=ev=>{
      const p=M.piece(doc,ev.target.value);
      $('#iv-name').value=p?.title || e.title;
    };
    if (await decision!=='make') return;
    const keep=$('#iv-keep').value, pieceId=$('#iv-target').value;
    try {
      const more=M.promotionOps(d,id,{title:$('#iv-name').value.trim(),
        kind:$('#iv-kind').value,...(pieceId && {pieceId}),...(keep!=='' && {keep:Number(keep)})});
      if (!await stage(false,more)) return;
      notice(S.review?'Find the new draft in Writing.':'Independent draft staged. Open it in Pieces to continue editing.');
      S.sel=more[0].id; S.pf='all'; S.q='';
    } catch (err) { notice(err.message,true); }
  };
  if (!current) return;
  const siblings=list.filter(e=>e.section===current.section), pos=siblings.indexOf(current);
  const position=$('#iv-pos');
  position.value=pos+1; position.max=siblings.length;
  function move(to) {
    if ($('#iv-sec').value!==current.section) return notice('Stage the new section first.',true);
    if (!Number.isInteger(to) || !siblings[to]) return notice('Choose a position between 1 and '+siblings.length+'.',true);
    const reordered=siblings.slice();
    reordered.splice(pos,1); reordered.splice(to,0,current);
    return stage(false,reordered.flatMap((e,i)=>e.order===i+1 ? [] : [{kind:'investigation',op:'update',id:e.id,set:{order:i+1}}]));
  }
  $('#iv-up').disabled=pos===0; $('#iv-down').disabled=pos===siblings.length-1;
  $('#iv-up').onclick=()=>move(pos-1);
  $('#iv-down').onclick=()=>move(pos+1);
  $('#iv-move').onclick=()=>move(position.valueAsNumber-1);
  position.onkeydown=e=>{ if(e.key==='Enter'){e.preventDefault(); e.stopPropagation(); move(position.valueAsNumber-1);} };
  $('#iv-delete').onclick=async()=>{
    if (await modal(`<h2>Remove ${h(current.title)}?</h2><p>Linked pieces are kept.</p>`,
      [{label:'cancel',value:'no',cls:'ghost'},{label:'Remove entry',value:'yes'}])!=='yes') return;
    if (await addOps([{kind:'investigation',op:'delete',id:current.id}])) open((siblings[pos+1] || siblings[pos-1])?.id || 'new:',true);
  };
}
