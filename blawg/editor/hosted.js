// Only explicit reader data ever crosses the GitHub boundary. The encrypted
// workspace includes the original base so a new login can reconcile remote edits.
import * as M from './model.js';
import { prepareInventory, validatePlan, allRows, editable, shown, bindInventoryEntries, entryMode, INV, HIDDEN } from './inventory-model.js';
import { publicDoc, privateRemainder } from './private-publish.js';
import { changedPaths } from './github.js';
import { readPrivate, writePrivate } from './private-store.js';

const repo = s => s.secret.owner + '/' + s.secret.repo;
const schema = 'blawg.private-writing/1';
const baseOf = snap => ({ ...M.docFromFiles({ ...snap.json, bodies:snap.bodies }), _knownFiles:snap.files });
const record = (s, plan, ops, files, base=s.base, snap=s.snap) => ({
  plan, base, ops, files, baseShas:snap.shas, baseFiles:snap.files, head:snap.head, branch:snap.branch
});
export function privateBackup(s) {
  if (!s.review.hosted && s.snap.transfer) {
    // Local previews begin with proposed layout changes. Never replay that
    // seed over an author's later work when moving to the online editor.
    const {initial,repository}=s.snap.transfer;
    const baseline=M.applyOps(s.base,initial);
    const current=M.applyOps(s.base,s.ops,s.files);
    const ops=privateRemainder(baseline.doc,current.doc);
    const restored=M.applyOps(baseline.doc,ops,s.files);
    if(baseline.errorCount || current.errorCount || restored.errorCount || M.diff(restored.doc,current.doc).length)
      throw Error('These edits need reconciliation. Keep the local backup.');
    return {schema,private:true,repository, ...record(s,s.review.plan,ops,s.files,baseline.doc,
      {shas:{},files:s.snap.files,head:null,branch:'main'})};
  }
  return {schema, private:true, repository:repo(s), ...record(s,s.review.plan,s.ops,s.files)};
}
export async function saveWriting(s, plan, ops, files, base, snap) {
  const revision = await writePrivate(s.key,repo(s),s.review?.revision||0,record(s,plan,ops,files,base,snap));
  return {hosted:true,plan,revision};
}

// During the transition from the old full catalogue to a reader-only
// repository, absent seeds used to disappear on rebase. Move them into
// private changes first. Compare public fields to the redacted baseline so
// a simultaneous edit on GitHub still requires explicit reconciliation.
function retainCatalogue(base,latest,ops) {
  const visible = new Set(M.corePieces(base).map(p=>p.id));
  if(!base.pieces.some(p=>!visible.has(p.id) && !M.piece(latest,p.id)) &&
     !base.groups.some(g=>g.hidden && !latest.groups.some(t=>t.id===g.id)))return {base,ops};
  const projected = publicDoc(base,base);
  projected.investigations = base.investigations; // handled separately below
  for (const key of ['groups','pieces','connections']) {
    const keep = new Set([...latest[key],...projected[key]].map(r=>r.id));
    const rows = new Map(projected[key].map(r=>[r.id,r]));
    projected[key] = base[key].filter(r=>keep.has(r.id)).map(r=>rows.get(r.id)||r);
  }
  return {base:projected,ops:[...privateRemainder(projected,base),...ops]};
}

// The old public entry may be the only current copy of a manuscript. Fold in
// local edits before rebasing onto a removed entry or a title-only placeholder.
function retainManuscripts(plan,base,latest,ops,files) {
  const existing=new Map(latest.investigations.entries.map(e=>[e.id,e]));
  const prior=base.investigations.entries;
  const missing=new Set(prior.filter(e=>!existing.has(e.id)).map(e=>e.id));
  const titles=new Set(prior.filter(e=>{
    const remote=existing.get(e.id);
    return (!e.question && remote?.question) || (!e.question && !e.previewOnly && remote?.previewOnly);
  }).map(e=>e.id));
  if(!missing.size && !titles.size) return {base,ops};
  const current=M.applyOps(base,ops,files);
  if(current.errorCount) throw Error('Could not restore the private entries. Your saved copy is unchanged.');
  // A full reset also covers unsent new entries and answers to items which
  // were already title-only. Later explicit choices on the new base survive.
  if(missing.size===prior.length || (titles.size && prior.every(e=>!existing.has(e.id)||existing.get(e.id).question))) {
    for(const e of prior)if(existing.has(e.id))titles.add(e.id);
    for(const e of current.doc.investigations.entries) if(!existing.has(e.id))missing.add(e.id);
  }
  const next=current.ops.filter(op=>op.kind!=='investigation'||(!missing.has(op.id)&&!titles.has(op.id)));
  for(const {id,...fields} of current.doc.investigations.entries) if(missing.has(id)) {
    next.push({op:'create',kind:'investigation',id,set:{...fields,state:'draft'}});
  }
  // Separate private text from the native public question. Keep the old
  // metadata in the comparison base so concurrent title/tag changes still
  // get normal field-level conflict checks, including in manual reconciliation.
  const owners=new Map(allRows(plan).filter(r=>r.destination===INV&&r.entryId).map(r=>[r.entryId,r]));
  const entries=prior.filter(e=>!missing.has(e.id)).map(before=>{
    const {id}=before;
    if(!titles.has(id))return before;
    const working=M.investigation(current.doc,id);
    if(!working)next.push({op:'delete',kind:'investigation',id});
    else {
      const owner=owners.get(id);
      if(!working.question) {
        const source=owner?editable(owner,current.doc):working.previewOnly
          ? {...working,...plan.entryDrafts?.[id],excerpt:working.excerpt}:working;
        const {body,excerpt='',textFormat='entry',links,video,demo}=source;
        const copy={body,excerpt,textFormat,links,video,demo};
        if(owner)Object.assign(owner,copy);
        else plan.entryDrafts={...plan.entryDrafts,[id]:copy};
      }
      if(owner)owner.preview=working.state==='live'?entryMode(existing.get(id)):HIDDEN;
      const set={};
      for(const k of ['title','section','order','tags','planned','state']) {
        if(!M.eq(before[k],working[k]))set[k]=working[k]??[];
      }
      if(Object.keys(set).length)next.push({op:'update',kind:'investigation',id,set});
    }
    const {excerpt,textFormat,previewOnly,question,...meta}=before;
    const remote=existing.get(id);
    const placement=remote.previewOnly?{previewOnly:true,excerpt:remote.excerpt}:{question:true};
    return {...meta,...placement,body:'',links:[],video:'',demo:''};
  });
  return {base:{...base,investigations:{...base.investigations,entries}},ops:next};
}
export async function openWriting(s, input) {
  const scope=repo(s);
  let saved;
  if (!input) saved=await readPrivate(s.key, scope);
  else if (input.schema===schema && input.private===true) {
    if(input.repository?.toLowerCase()!==scope.toLowerCase() || input.branch!==s.snap.branch) throw Error('Choose a backup for this repository and branch.');
    saved=input;
  } else {
    // Import the decisions only. The export also contains old copies of live
    // text. Treating it as a changeset would replace later writing on GitHub.
    const plan=prepareInventory(input,s.base).plan, base=baseOf(s.snap);
    // A legacy inventory has only titles for missing seeds. Never fabricate
    // their manuscripts or revive old live pages. Full private backups retain
    // the originals, including their Markdown and placement.
    const original=privateRemainder(base,s.base);
    for(const {pieceId:id,title,state} of plan.pieceRegister) {
      if(!M.piece(s.base,id) && ['draft','seed'].includes(state))
        original.push({op:'create',kind:'piece',id,set:{title,state}});
    }
    saved=record(s,plan,original,s.device?.files||{},base);
  }
  if(!saved)return false;
  if(localStorage.getItem('blawg.editor.pending') || s.ops.length || Object.keys(s.files).length) throw Error('Resolve pending changes in the original editor before opening Writing.');
  const plan=validatePlan(M.clone(saved.plan));
  let {base,ops,files,revision}=saved;
  let snap=s.snap;
  if(s.readOnly || changedPaths(saved.baseShas,s.snap.shas).length) {
    const latest=baseOf(s.snap);
    if(!s.readOnly) {
      ({base,ops}=retainManuscripts(plan,base,latest,ops,files));
      ({base,ops}=retainCatalogue(base,latest,ops));
    }
    const rb=s.readOnly?null:M.rebase(base,latest,ops);
    if(rb && !rb.conflicts.length && !rb.dropped.length && !M.applyOps(latest,rb.ops,files).errorCount) {
      base=latest; ops=rb.ops;
    } else {
      snap={...snap, shas:saved.baseShas, files:saved.baseFiles, head:saved.head};
      s.conflicts=rb?.conflicts||[]; s.dropped=rb?.dropped||[];
    }
  }
  const current=M.applyOps(base,ops,files);
  if(current.errorCount) throw Error('This copy has invalid changes. Your saved data was left intact.');
  bindInventoryEntries(plan,current.doc);
  // An inventory is a private starting point. Its old visibility decisions
  // cannot authorize re-publication on import, on backup restore, or in bulk.
  const live=new Set(current.doc.investigations.entries.filter(e=>e.state==='live').map(e=>e.id));
  for(const row of allRows(plan)) if(shown(row)&&!live.has(row.entryId))row.preview=HIDDEN;
  const review=input ? await saveWriting(s,plan,ops,files,base,snap) : {hosted:true,plan,revision};
  Object.assign(s,{review,base,ops,files,snap,device:null,op:null,importing:null,library:null});
  return true;
}
export async function assertCurrentWriting(s) {
  const latest=await readPrivate(s.key,repo(s));
  if(latest?.revision!==s.review.revision)throw Error('Writing changed in another tab. Reload before publishing.');
}
export async function publication(s,doc,remote) {
  if (!remote || changedPaths(s.snap.shas,remote.shas).length) throw Error('GitHub changed. Reload to compare the new text before publishing. Your private edits are safe.');
  await assertCurrentWriting(s);
  const base=baseOf(remote), published=publicDoc(base,doc), ops=privateRemainder(published,doc);
  if(M.applyOps(published,ops,s.files).errorCount)throw Error('Some private edits cannot be restored. Resolve invalid links or changes before publishing.');
  return {base,published,ops,entries:M.diff(base,published)};
}
