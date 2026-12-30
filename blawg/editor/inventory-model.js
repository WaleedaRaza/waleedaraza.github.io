// Private editorial decisions never go in the public document. A placement can
// produce a small, ordinary editor operation. Provenance never becomes a link.
import * as M from './model.js';
export const INV = 'Investigations', CORE = 'Core Collections', INSIDE = 'Inside another entry';
export const FULL = 'Full entry', PREVIEW = 'Preview only', OPEN = 'Open question', HIDDEN = 'Hidden';
export const destinations = [INV, CORE, 'Projects', INSIDE, 'Private'];
export const formats = ['Entry','Blog post','Essay','Video essay','Demo','Reel / Short','Collection','Introduction','Project record','Part of entry','Reference'];
export const modes = { [INV]: [HIDDEN, OPEN, PREVIEW, FULL], [CORE]: [HIDDEN,'Keep live'], Projects:[HIDDEN,'Keep mention'], [INSIDE]:['Inside parent'], Private:[HIDDEN] };
const treatments = { 'Blog post':'post', Essay:'essay', 'Video essay':'video', Demo:'demo', 'Reel / Short':'short' };
export const allRows = plan => [...plan.decisions, ...plan.companions];
export const shown = row => row.destination === INV && [FULL, OPEN, PREVIEW].includes(row.preview);
export const entryMode = e => e.state!=='live'?HIDDEN:e.question?OPEN:e.previewOnly?PREVIEW:FULL;
function check(ok,msg) { if (!ok) throw Error(msg); }
function index(items,key='id') {
  const map = new Map(items.map(item=>[item[key],item]));
  check(map.size === items.length && !map.has(undefined) && !map.has(null), 'Missing or duplicate ' + key);
  return map;
}
export function validatePlan(plan) {
  check(plan?.meta?.schema === 'blawg.editorial/1' && plan.meta.private === true && plan.meta.publish === false,'Expected a private BLAWG editorial export.');
  const sources = index(plan.sources), byId = index(allRows(plan)), legacy = index(plan.legacyBoard);
  index(plan.sources,'uuid'); index(plan.pieceRegister,'pieceId');
  check(plan.decisions.length === sources.size && plan.decisions.every(d=>sources.has(d.id)), 'Every original needs one decision.');
  const used = new Set(), entryIds = new Set();
  for (const r of byId.values()) {
    check(typeof r.title === 'string' && r.title.trim().length && r.sourceIds.length && r.sourceIds.every(id=>sources.has(id)), 'Missing title or source on '+r.id);
    check(destinations.includes(r.destination) && modes[r.destination].includes(r.preview), 'Invalid placement on '+r.id);
    if (r.destination===INV) check(M.sections.includes(r.section),'Choose a section for '+r.title);
    if (r.destination===INSIDE) check(byId.get(r.insideId)?.destination === INV, 'Choose a parent investigation for '+r.title);
    if (r.legacyId) {
      check(legacy.has(r.legacyId) && !used.has(r.legacyId),'Unresolved or duplicate legacy ID');
      used.add(r.legacyId);
    }
    if (r.entryId) {
      check(M.ID_RE.test(r.entryId) && !entryIds.has(r.entryId), 'Duplicate or invalid reader ID');
      entryIds.add(r.entryId);
    }
    if('excerpt' in r)check(typeof r.excerpt==='string','Invalid entry preview');
    if(r.textFormat)check(['entry','post','essay'].includes(r.textFormat),'Invalid text format');
    check(Array.isArray(r.formats) && r.formats.every(f=>formats.includes(f)), 'Unknown format');
    check(Array.isArray(r.tags) && r.tags.every(x=>typeof x==='string'), 'Invalid topic tags');
  }
  check(used.size === legacy.size,'Every earlier board entry must have one owner.');
  return plan;
}
export function orderedRows(plan) {
  const after = new Map();
  for (const c of plan.companions) {
    const id = c.sourceIds[0];
    if (!after.has(id)) after.set(id,[]);
    after.get(id).push(c);
  }
  return plan.decisions.flatMap(r=>[r,...(after.get(r.id)||[])]);
}
const blank = () => ({body:'', links:[], video:'', demo:''});
export function editable(row,doc) {
  const r = { ...blank(), ...M.clone(row) };
  const e = r.entryId && M.investigation(doc,r.entryId);
  if (!e && shown(r)) r.preview=HIDDEN;
  if (e && r.destination===INV && (!r.shelved || e.state==='live')) {
    Object.assign(r,{title:e.title,section:e.section,order:e.order,tags:e.tags||[],preview:entryMode(e)});
    r.formats = ['Entry',...Object.keys(treatments).filter(k=>e.planned.includes(treatments[k])),
      ...r.formats.filter(f=>f!=='Entry'&&!treatments[f])];
    if (e.previewOnly) r.excerpt=e.excerpt;
    else if (!e.question) Object.assign(r,{body:e.body,excerpt:e.excerpt||'',textFormat:e.textFormat || 'entry',links:M.clone(e.links),video:e.video,demo:e.demo});
  }
  if (r.destination===CORE && r.pieceId && r.preview==='Keep live') {
    const p = M.piece(doc,r.pieceId);
    if (p && M.isPieceVisible(doc,p)) { r.tags=p.tags||[]; r.order=p.coreOrder; }
    else r.preview=HIDDEN;
  }
  return r;
}
function unused(doc,rows,r) {
  const stem = M.slug(r.title) || 'question';
  const taken = new Set([...rows.map(x=>x.entryId || x.legacyId), ...doc.investigations.entries.map(e=>e.id)]);
  let id=stem, i=2;
  while (taken.has(id)) id=stem+'-'+i++;
  return id;
}
function opFor(r,doc,rows) {
  const e = r.entryId && M.investigation(doc,r.entryId);
  if (!shown(r)) {
    if (e && e.state==='live') return {op:'update',kind:'investigation',id:e.id,set:{state:'draft'}};
    return null;
  }
  const question = r.preview===OPEN, previewOnly=r.preview===PREVIEW;
  check(!previewOnly || r.excerpt?.trim(), 'Write an entry preview or choose Title only.');
  check(question || previewOnly || r.body?.trim() || r.video || r.demo || r.links?.length, 'Full entries need real text, a link or media. You can also select Title only.');
  const set = {
    title:r.title, section:r.section, order:r.order, tags:r.tags, state:'live', question, previewOnly,
    planned:r.formats.filter(f=>treatments[f]).map(f=>treatments[f]),
    excerpt:question?'':r.excerpt||'',
    textFormat:question||previewOnly?'entry':r.textFormat||'entry',
    ...(question || previewOnly ? blank() : {body:r.body, links:r.links, video:r.video, demo:r.demo})
  };
  if (!r.entryId) r.entryId=unused(doc,rows,r);
  return {op:e?'update':'create',kind:'investigation',id:r.entryId,set};
}
// Match a previously hidden source when a later checkout adds its title.
// Reserve existing owner IDs first. Never infer ownership from a slug alone.
export function bindInventoryEntries(plan,doc) {
  const rows=orderedRows(plan);
  const claimed=new Set(rows.map(r=>r.entryId||r.legacyId).filter(Boolean));
  for (const r of rows) {
    r.entryId=r.entryId||r.legacyId||null;
    if (!r.entryId && r.destination===INV) {
      const stem=M.slug(r.title)||'question';
      const eligible=e=>!claimed.has(e.id) && e.title===r.title && e.section===r.section;
      const match=doc.investigations.entries.find(e=>e.id===stem && eligible(e)) ||
        doc.investigations.entries.find(e=>eligible(e) && e.id.startsWith(stem+'-') &&
          /^(?:[2-9]|[1-9]\d+)$/.test(e.id.slice(stem.length+1)));
      if (match) { r.entryId=match.id; claimed.add(match.id); }
    }
  }
}
// Used once, against a known checkout. No stored operations or bodies are reset on restart.
export function prepareInventory(data,doc) {
  const plan=validatePlan(M.clone(data)), rows=orderedRows(plan);
  const legacy=index(plan.legacyBoard), sources=index(plan.sources), ops=[], warnings=[];
  const order = new Map(), core = new Map(plan.meta.coreIds.map((id,i)=>[id,i+1]));
  bindInventoryEntries(plan,doc);
  for (const r of rows) {
    const src=sources.get(r.id);
    const original=legacy.get(r.legacyId);
    const current=r.entryId && M.investigation(doc,r.entryId);
    const live=src?.publicNow;
    if (live?.kind==='piece') {
      r.pieceId=live.pieceId;
      const p=M.piece(doc,r.pieceId);
      check(p && p.state==='live', 'Review existing publication '+r.pieceId);
      const type=r.formats.find(f=>['Blog post','Essay','Collection'].includes(f));
      ops.push({op:'update',kind:'piece',id:r.pieceId,set:{tags:r.tags,coreOrder:core.get(r.pieceId),...(!p.type&&type?{type}:{})}});
    }
    if (original?.markdown && r.body===undefined) r.body=original.markdown;
    // A published title has no body to import. Keep its manuscript and links
    // in the private plan and never use the export's earlier visibility.
    if ((current?.question || current?.previewOnly) && r.destination===INV) {
      r.preview=entryMode(current);
      if(current.previewOnly)r.excerpt=current.excerpt;
      r.order=current.order;
      r.links??=(original?.linkLabels||[]).map(([id,label,kind])=>({id,label,kind:kind||'related'}));
      continue;
    }
    if (r.destination !== INV) continue;
    if (!shown(r)) {
      if (current?.state==='live') warnings.push('Kept newer live entry '+current.id);
      continue;
    }
    r.order=(order.get(r.section)||0)+1; order.set(r.section,r.order);
    // The repository now owns the text, ordering, tags and publication state.
    // editable() will read them directly from the matched record.
    if (current && !r.legacyId) continue;
    if (current && current.body !== original?.markdown) warnings.push('Kept newer text for '+current.id);
    if (current && current.title!==original?.title && current.title!==r.title) {
      warnings.push('Kept newer title for '+current.id);
      r.title=current.title;
    }
    if (current?.state==='draft') { warnings.push('Kept draft '+current.id); continue; }
    Object.assign(r,{...blank(),body:original?.markdown||'',links:(original?.linkLabels||[]).map(([id,label])=>({id,label,kind:'related'}))});
    if (current) Object.assign(r,{body:current.body,excerpt:current.excerpt||'',textFormat:current.textFormat||'entry',links:current.links,video:current.video,demo:current.demo});
    if (r.preview===OPEN && (r.body.trim() || r.links.length || r.video || r.demo)) { r.preview=FULL; warnings.push('Kept text for '+r.title); }
    ops.push(opFor(r,doc,rows));
  }
  return {plan:validatePlan(plan),ops,warnings};
}
export function inventoryView(plan,doc) {
  return orderedRows(plan).map(row=>editable(row,doc));
}
// Preserve each sibling's relative position when moving one item by reader rank.
export function siblings(doc,kind,section) {
  return kind==='piece' ? M.corePieces(doc) : doc.investigations.entries
    .filter(e=>e.state==='live' && e.section===section).sort((a,b)=>a.order-b.order);
}
export function positioningOps(doc,kind,id,position,section) {
  const field=kind==='piece'?'coreOrder':'order';
  const others=siblings(doc,kind,section).filter(x=>x.id!==id);
  check(Number.isSafeInteger(position) && position>0,'Enter a positive whole number for position.');
  others.splice(position-1,0,null);
  return others.flatMap((x,i)=>x && x[field]!==i+1 ? [{op:'update',kind,id:x.id,set:{[field]:i+1}}] : []);
}
// Batch inputs are private. Return a next plan + allowlisted native operations, never a mutated original.
export function reviseInventory(plan,doc,updates) {
  const next=M.clone(plan), rows=allRows(next), byId=index(rows), ops=[];
  const touched=new Set();
  const fields=['title','destination','section','formats','tags','preview','insideId','editorNote','body','video','demo','links','pieceId','order','textFormat','excerpt'];
  for (const {id,set} of updates) {
    const row=byId.get(id);
    check(row && !touched.has(id),'Unknown or repeated inventory ID '+id); touched.add(id);
    check(Object.keys(set).every(k=>fields.includes(k)),'This field cannot be changed here.');
    const old=editable(row,doc), r={...old,...M.clone(set)};
    for (const field of ['editorNote','body','video','demo']) {
      if(field in set) check(typeof set[field]==='string','Expected text for '+field);
    }
    if('order' in set)check(Number.isFinite(r.order)&&r.order>0,'Enter a positive reader position.');
    if('links' in set)check(Array.isArray(r.links)&&r.links.every(l=>l&&typeof l.id==='string'&&typeof l.label==='string'&&['essay','related','post'].includes(l.kind)),'Invalid link.');
    if('pieceId' in set&&r.pieceId)check(M.piece(doc,r.pieceId),'Choose an existing piece.');
    r.title=r.title.trim(); r.tags=M.normalizeTags(r.tags);
    if (old.destination!==r.destination && !('preview' in set)) r.preview=modes[r.destination]?.[0];
    if (r.destination!==INSIDE) r.insideId=null;
    if (r.destination===INV) {
      if (!r.formats.includes('Entry')) r.formats.unshift('Entry');
      if (!r.order || ((r.section!==old.section || !shown(old)) && !('order' in set))) {
        r.order=1+Math.max(0,...siblings(doc,'investigation',r.section).map(x=>x.order||0),
          ...ops.filter(x=>x.kind==='investigation' && x.set.section===r.section).map(x=>x.set.order||0));
      }
    }
    if (r.destination!==INV || !shown(r)) {
      // Preserve a private copy even if a reader row is demoted or changes destination.
      if (row.entryId && M.investigation(doc,row.entryId)) {
        const e=M.investigation(doc,row.entryId);
        if (e.state==='live') ops.push({op:'update',kind:'investigation',id:e.id,set:{state:'draft'}});
      }
      r.shelved=true;
    } else {
      r.shelved=false;
      ops.push(opFor(r,doc,rows));
    }
    if (r.destination===CORE && r.preview==='Keep live' && r.id!==plan.meta.introSourceId) {
      const p=M.piece(doc,r.pieceId);
      check(p && M.isPieceVisible(doc,p),'Select an existing live piece. Open the manuscript in Writing and choose Show in Core first.');
      const patch={tags:r.tags};
      if (r.order && ('order' in set || !p.coreOrder)) patch.coreOrder=r.order;
      ops.push({op:'update',kind:'piece',id:p.id,set:patch});
    }
    Object.assign(row,r);
  }
  return {plan:validatePlan(next),ops};
}
