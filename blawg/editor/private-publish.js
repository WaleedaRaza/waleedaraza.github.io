// Publish only visible works. Retain draft records and unredacted text privately.
import * as M from './model.js';
import {editorBoard} from './investigation-model.js';

const index = rows => new Map(rows.map(row => [row.id, row]));

export function publicDoc(base, doc) {
  const old = M.clone(base), out = M.clone(doc);
  const pieces = index(old.pieces), groups = index(old.groups), connections = index(old.connections);
  const visible = new Set(M.corePieces(doc).map(p => p.id));

  // Strip the entire reference to a private target. Keep the ordinary words
  // of an already published link, including on subsequent saves of this draft.
  function clean(row, before, fields) {
    for (const key of fields) {
      if (!row[key]) continue;
      row[key] = row[key].replace(/\[([^\]]*)\]\(piece:([a-z0-9-]+)\)/g, (link, words, id) =>
        visible.has(id) ? link : before?.[key]?.includes(words) ? words : '.');
    }
    return row;
  }
  out.groups = out.groups.filter(g => !g.hidden).map(g => clean(g, groups.get(g.id), ['intro']));
  out.pieces = out.pieces.filter(p => visible.has(p.id))
    .map(p => clean(p, pieces.get(p.id), ['bodyText', 'desc', 'corePreview']));
  out.connections = out.connections.filter(c => c.state === 'live' && c.ends.every(id => visible.has(id)))
    .map(c => clean(c, connections.get(c.id), ['text', 'label']));
  clean(out.site, old.site, ['intro', 'tvIntro', 'browseIntro']);
  out.site.featured = out.site.featured.filter(id => visible.has(id));

  // Only gallery items, public defaults, and illustrations used by a visible
  // piece can introduce new assets. Keep existing unused art unchanged.
  const art = index(old.art.library), used = new Set(out.art.gallery);
  for (const p of out.pieces) if (visible.has(p.id)) for (const id of p.art) used.add(id);
  for (const id of Object.values(out.art.assign.type)) used.add(id);
  for (const [key, id] of Object.entries(out.art.assign.group)) {
    if (out.groups.some(g => g.id === key && !g.hidden)) used.add(id);
    else delete out.art.assign.group[key];
  }
  out.art.library = out.art.library.map(a => used.has(a.id)
    ? clean(a, art.get(a.id), ['caption']) : art.get(a.id)).filter(Boolean);

  const previous = index(old.investigations.entries);
  clean(out.investigations, old.investigations, ['intro']);
  for (const e of out.investigations.entries) clean(e, previous.get(e.id), ['body', 'excerpt']);
  out.investigations = editorBoard(M.publicInvestigations(out));
  return out;
}

// Recreate just the unpublished differences over the new public snapshot.
// Create prerequisites first, so a private entry can link to a new draft
// which itself uses artwork and a category created in the same session.
export function privateRemainder(published, doc) {
  const order = ['group', 'art', 'piece', 'assign', 'connection', 'investigation', 'investigations', 'site'];
  const changes = M.diff(published, doc).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const defaults = { tags: [], question: false, previewOnly:false, textFormat:'entry', excerpt:'', caption: '', quotes: {} };
  return changes.map(({ kind, id, sign, fields }) => {
    if (kind === 'assign') {
      const [target, key] = id.split(':');
      const value = fields[0].new;
      return { op: 'assign', kind: 'art', target, key, art: target === 'gallery' ? value : value ? [value] : [] };
    }
    if (sign === '-') return { op: 'delete', kind, id };
    const set = Object.fromEntries(fields.map(({ f, new: value }) =>
      [f, value === undefined ? defaults[f] ?? null : value]));
    if (kind === 'site' || kind === 'investigations') return { op: 'update', kind, set };
    // A live entry whose sole linked work became hidden is no longer
    // publishable. Keep it editable with all its original links as a draft.
    if (kind === 'investigation' && sign === '+' && set.state === 'live' &&
        !set.question && !set.previewOnly && !set.body?.trim() && !set.video && !set.demo &&
        !set.links?.some(link => M.isPieceVisible(doc, M.piece(doc, link.id)))) set.state = 'draft';
    return { op: sign === '+' ? 'create' : 'update', kind, id, set };
  });
}
