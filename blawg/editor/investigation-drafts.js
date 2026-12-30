// GitHub serves the whole repo. Device drafts and references to unpublished work
// stay in the editor vault, including after a successful save of unrelated changes.
import * as M from './model.js';

export function deviceCopy(doc, files) {
  const page = M.publicInvestigations(doc);
  const shown = new Map(page.entries.map(e => [e.id, e]));
  const rows = [];
  for (const row of doc.investigations?.entries || []) {
    const current = shown.get(row.id);
    if (!current) rows.push({ row: { ...row, state: 'draft' } });
    else if (current.body !== row.body || !M.eq(current.links, row.links)) {
      rows.push({ row, current });
    }
  }
  const intro = doc.investigations?.intro || '';
  const local = {};
  const publicPaths = new Set(M.docTextImages(doc));
  for (const p of M.docTextImages(doc, true)) if (!publicPaths.has(p) && files[p]) local[p] = files[p];
  return { rows, files: local, ...(intro !== page.intro && { intro, visibleIntro: page.intro }) };
}

export function restoreDevice(doc, local) {
  const board = doc.investigations;
  if (!board || !local) return;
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
      const ids = new Set([...current.links, ...remote.links].map(l => l.id));
      for (const l of row.links) if (!ids.has(l.id) && M.piece(doc, l.id)) remote.links.push(M.clone(l));
    }
  }
}
