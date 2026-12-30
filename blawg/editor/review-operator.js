// Structured commands for an offline session. Private selection happens before the
// native change tool runs. Never attach this index to a model request.
import * as M from './model.js';
import * as O from './operator.js';
import { inventoryView, reviseInventory } from './inventory-model.js';

export function reviewCommands(plan,doc,cs,files={}) {
  const errors=M.checkChangeset(cs);
  if(errors.length)throw Error(errors.join('; '));
  const session=O.createSession(doc,{...files,...cs.files});
  const updates=[],native=[],notes=[];
  const byId=new Map(inventoryView(plan,doc).map(r=>[r.id,r]));
  for (const op of cs.ops) {
    if(op.kind!=='inventory'){ native.push(op);continue; }
    if(native.length)throw Error('List inventory edits first, followed by native blog edits.');
    if(op.op!=='update' || !op.set || Object.keys(op).some(k=>!['op','kind','id','set'].includes(k)))throw Error('Use update with an inventory ID and a set object.');
    const r=byId.get(op.id);
    if(!r)throw Error('Unknown inventory ID '+op.id);
    const set=M.clone(op.set);
    if('append' in set){
      if('body' in set || typeof set.append!=='string')throw Error('Use append or body, one at a time.');
      set.body=[r.body.trimEnd(),set.append.trim()].filter(Boolean).join('\n\n');
      delete set.append;
    }
    for (const [key,field] of [['addTags','tags'],['addFormats','formats']]) {
      if(!(key in set))continue;
      if(!Array.isArray(set[key])||field in set)throw Error('Use '+key+' with a list.');
      set[field]=[...new Set([...r[field],...set[key]])];delete set[key];
    }
    if('linkPiece' in set) {
      const p=M.piece(doc,set.linkPiece);
      if(!p || 'links' in set)throw Error('Choose one existing piece ID for linkPiece.');
      set.links=r.links.some(l=>l.id===p.id)?r.links:[...r.links,{id:p.id,label:p.title,kind:'related'}];
      delete set.linkPiece;
    }
    updates.push({id:r.id,set});
    notes.push(r.id+' · '+r.title+' → '+JSON.stringify(set));
  }
  const revised=updates.length?reviseInventory(plan,doc,updates):{plan,ops:[]};
  const ops=[...revised.ops,...native];
  if(ops.length){
    const result=O.runTool(session,'change',{ops});
    if(result.isError)throw Error(result.text);
  }
  return {plan:revised.plan,ops:session.ops,files:cs.files||{},notes,doc:session.doc};
}
