// GitHub serves the whole repo. Device drafts and references to unpublished work
// stay in the editor vault, including after a successful save of unrelated changes.
import * as M from './model.js';

import {publicDoc,privateRemainder} from './private-publish.js';

// The standalone editor has no inventory. Keep the same private delta as
// hosted Writing, with enough baseline information to reconcile remote edits.
export function deviceCopy(doc, files, published=publicDoc(doc,doc)) {
  const ops=privateRemainder(published,doc);
  if(!ops.length)return null;
  const used=new Set([...published.pieces.map(p=>p.img),...published.art.library.map(a=>a.src),...M.docTextImages(published)]);
  const paths=new Set([...doc.pieces.map(p=>p.img),...doc.art.library.map(a=>a.src),...M.docTextImages(doc,true)]);
  const local=Object.fromEntries(Object.entries(files).filter(([path])=>paths.has(path)&&!used.has(path)));
  const restored=M.applyOps(published,ops,files);
  if(restored.errorCount)throw Error('Could not retain the private draft. No changes were sent.');
  return {base:published,ops,files:local};
}

export function restoreDevice(doc, local) {
  const board = doc.investigations;
  if (!board || !local) return;
  if(local.ops) {
    const rb=M.rebase(local.base,doc,local.ops);
    const restored=M.applyOps(doc,rb.ops,local.files);
    if(rb.conflicts.length || rb.dropped.length || restored.errorCount) {
      const error=Error('GitHub changed. Compare your private edits before saving.');
      error.deviceConflict=true;
      throw error;
    }
    Object.assign(doc,restored.doc);
    return;
  }
  // Backward compatibility with the original entry-only device vault.
  if (local.intro && board.intro === local.visibleIntro) board.intro = local.intro;
  for (const { row, current } of local.rows) {
    const remote = M.investigation(doc, row.id);
    if (!current) {
      if (!remote) board.entries.push(M.clone(row));
      // Preserve a colliding device-only draft without replacing a new remote entry.
      else {
        let id = row.id + '-local';
        while (M.investigation(doc, id)) id += '-copy';
        board.entries.push({ ...M.clone(row), id, state: 'draft' });
      }
    } else if (remote) {
      if (remote.body === current.body) remote.body = row.body;
      const ids = new Set([...(current.links || []), ...remote.links].map(l => l.id));
      for (const l of row.links) if (!ids.has(l.id) && M.piece(doc, l.id)) remote.links.push(M.clone(l));
    }
  }
}
