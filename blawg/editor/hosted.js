// Only explicit reader data ever crosses the GitHub boundary. The encrypted
// workspace includes the original base so a new login can reconcile remote edits.
import * as M from './model.js';
import { prepareInventory, validatePlan } from './inventory-model.js';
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
  return {schema, private:true, repository:repo(s), ...record(s,s.review.plan,s.ops,s.files)};
}
export async function saveWriting(s, plan, ops, files, base, snap) {
  const revision = await writePrivate(s.key,repo(s),s.review?.revision||0,record(s,plan,ops,files,base,snap));
  return {hosted:true,plan,revision};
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
    saved=record(s,plan,privateRemainder(base,s.base),s.device?.files||{},base);
  }
  if(!saved)return false;
  if(localStorage.getItem('blawg.editor.pending') || s.ops.length || Object.keys(s.files).length) throw Error('Resolve pending changes in the original editor before opening Writing.');
  const plan=validatePlan(saved.plan);
  let {base,ops,files,revision}=saved;
  let snap=s.snap;
  if(s.readOnly || changedPaths(saved.baseShas,s.snap.shas).length) {
    const latest=baseOf(s.snap);
    const rb=s.readOnly?null:M.rebase(base,latest,ops);
    if(rb && !rb.conflicts.length && !rb.dropped.length && !M.applyOps(latest,rb.ops,files).errorCount) {
      base=latest; ops=rb.ops;
    } else {
      snap={...snap, shas:saved.baseShas, files:saved.baseFiles, head:saved.head};
      s.conflicts=rb?.conflicts||[]; s.dropped=rb?.dropped||[];
    }
  }
  if(M.applyOps(base,ops,files).errorCount) throw Error('This copy has invalid changes. Your saved data was left intact.');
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
