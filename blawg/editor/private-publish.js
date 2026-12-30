// The plain repository already contains seeds and drafts. Project changes onto
// those records without sending subsequent private revisions to GitHub.
import * as M from './model.js';

const index = rows => new Map(rows.map(row => [row.id, row]));

export function publicDoc(base, doc) {
  const old = M.clone(base), out = M.clone(doc);
  const pieces = index(old.pieces), groups = index(old.groups), connections = index(old.connections);
  const visible = new Set(M.corePieces(doc).map(p => p.id));

  // A link label can be a draft's title. Don't copy either the label or slug.
  // Leave previously published links intact when editing unrelated prose.
  function clean(row, before, fields) {
    for (const key of fields) {
      if (!row[key] || row[key] === before?.[key]) continue;
      row[key] = row[key].replace(/\[([^\]]*)\]\(piece:([a-z0-9-]+)\)/g, (link, words, id) =>
        visible.has(id) || before?.[key]?.includes(link) ? link : '…');
    }
    return row;
  }
  out.groups = out.groups.map(g => {
    const prior = groups.get(g.id);
    if (g.hidden) return prior && { ...prior, hidden: true };
    return clean(g, prior, ['intro']);
  }).filter(Boolean);
  out.pieces = out.pieces.map(p => {
    const prior = pieces.get(p.id);
    if (visible.has(p.id)) return clean(p, prior, ['bodyText', 'desc', 'corePreview']);
    if (!prior) return null;
    // Hiding a public piece is a state change only. Its previous Markdown is
    // already in Git, and may differ completely from the new private version.
    if (M.isPieceVisible(out, prior)) prior.state = 'draft';
    return prior;
  }).filter(Boolean);

  const retained = index(out.pieces);
  out.connections = out.connections.map(c => {
    const prior = connections.get(c.id);
    if (c.state === 'live' && c.ends.every(id => visible.has(id))) {
      return clean(c, prior, ['text', 'label']);
    }
    if (!prior || !prior.ends.every(id => retained.has(id))) return null;
    if (c.state === 'draft' || prior.ends.every(id => visible.has(id))) prior.state = 'draft';
    return prior;
  }).filter(Boolean);
  clean(out.site, old.site, ['intro', 'tvIntro', 'browseIntro']);
  out.site.featured = out.site.featured.filter(id =>
    visible.has(id) || (retained.has(id) && old.site.featured.includes(id)));

  // Only gallery items, public defaults, and illustrations used by a visible
  // piece can introduce new assets. Keep existing unused art unchanged.
  const art = index(old.art.library), used = new Set(out.art.gallery);
  for (const p of out.pieces) if (visible.has(p.id)) for (const id of p.art) used.add(id);
  for (const id of Object.values(out.art.assign.type)) used.add(id);
  for (const [key, id] of Object.entries(out.art.assign.group)) {
    if (out.groups.some(g => g.id === key && !g.hidden)) used.add(id);
    else if (old.art.assign.group[key]) out.art.assign.group[key] = old.art.assign.group[key];
    else delete out.art.assign.group[key];
  }
  out.art.library = out.art.library.map(a => used.has(a.id)
    ? clean(a, art.get(a.id), ['caption']) : art.get(a.id)).filter(Boolean);

  const previous = index(old.investigations.entries);
  clean(out.investigations, old.investigations, ['intro']);
  for (const e of out.investigations.entries) clean(e, previous.get(e.id), ['body']);
  out.investigations = M.publicInvestigations(out);
  return out;
}

// Recreate just the unpublished differences over the new public snapshot.
// Create prerequisites first, so a private entry can link to a new draft
// which itself uses artwork and a category created in the same session.
export function privateRemainder(published, doc) {
  const order = ['group', 'art', 'piece', 'assign', 'connection', 'investigation', 'investigations', 'site'];
  const changes = M.diff(published, doc).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const defaults = { tags: [], question: false, caption: '', quotes: {} };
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
        !set.question && !set.body?.trim() && !set.video && !set.demo &&
        !set.links?.some(link => M.isPieceVisible(doc, M.piece(doc, link.id)))) set.state = 'draft';
    return { op: sign === '+' ? 'create' : 'update', kind, id, set };
  });
}
