// Blawg editor data model: the working document, changeset ops, validation, diff,
// serializing to the repo's plain files and the rules every commit must pass (the file rules of tools/blawg/check_public.py).
// Pure functions, no DOM.

import {
  investigation, investigationFields, changeInvestigation, publicInvestigations, validateBoard, editorBoard,
  workingDocument, promotion, normalizeTags,
} from './investigation-model.js';
export { sections, investigation, publicInvestigations, videoId, validDemo, normalizeTags, isPieceVisible, corePieces } from './investigation-model.js';

export const TYPES = ['Principle', 'Question', 'Stance', 'Case study', 'Reaction', 'Log', 'Note', 'Door', 'Essay', 'Blog post', 'Video essay', 'Demonstration', 'Collection'];
export const STATES = ['seed', 'draft', 'live'];
export const CONN_STATES = ['draft', 'live'];
export const ART_TARGETS = ['piece', 'type', 'group', 'gallery'];
export const AUTHORS = ['waleed', 'claude', 'warb'];
export const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const IMG_RE = /^blawg\/img\/[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png)$/;
export const ART_IMG_RE = /^blawg\/art\/[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png)$/;
export const ASCII_RE = /^assets\/ascii\/[a-z0-9]+(?:-[a-z0-9]+)*\.js(?:#[A-Za-z0-9._-]+)?$/;
export const ART_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/; // art ids follow the ascii catalog (e.g. "Tree.oak")
export const MAX_IMG_BYTES = 400 * 1024;

export const PATHS = {
  pieces: 'blawg/data/pieces.json',
  connections: 'blawg/data/connections.json',
  art: 'blawg/data/art.json',
  groups: 'blawg/data/groups.json',
  site: 'blawg/data/site.json',
  sections: 'blawg/data/sections.json',
  investigations: 'blawg/data/investigations.json',
  featured: 'blawg/data/featured.json',   // the pieces the portfolio's Writing section shows, in order
  md: (id) => `blawg/pieces/${id}.md`,
};

const PIECE_FIELDS = ['title', 'desc', 'group', 'type', 'state', 'body', 'img', 'art', 'tags', 'coreOrder', 'corePreview'];
const PIECE_KEYS = new Set(['id', ...PIECE_FIELDS, 'locked', 'cipher']);
const CONN_FIELDS = ['ends', 'text', 'label', 'state', 'quotes'];
const ART_FIELDS = ['name', 'kind', 'src', 'caption'];
const SITE_TEXT = { intro: 'intro', tvIntro: 'TV introduction', browseIntro: 'browsing introduction' };
const SITE_COLORS = { tagColors: 'topic tag colors', formatColors: 'format label colors' };
export const READER_COLORS = Object.freeze({
  tagColors: Object.freeze({ dark: '#ff6b35', paper: '#ab430e' }),
  formatColors: Object.freeze({ dark: '#00d4aa', paper: '#176d61' }),
});
// Defaults are visible in the editor without rewriting older data. An explicit empty string hides a passage.
export const SITE_DEFAULTS = Object.freeze({
  tvIntro: 'These animations are drawn with text. Each frame is a grid of characters, recorded here so you can watch it on any screen.',
  browseIntro: 'Core Collections brings together my longer pieces.',
});
export const siteText = (site, field) => site?.[field] ?? SITE_DEFAULTS[field] ?? '';

// Settings are optional so older files retain the reader's theme defaults.
// A reset is an update operation, never a value written into site.json.
function siteSettings(source, allowReset = false) {
  const out = optionalText(source, Object.keys(SITE_TEXT));
  for (const key of Object.keys(SITE_COLORS)) {
    if (!source || !Object.hasOwn(source, key)) continue;
    const pair = source[key];
    if (allowReset && pair === null) { out[key] = null; continue; }
    if (!pair || typeof pair !== 'object' || Array.isArray(pair) || Object.keys(pair).length !== 2 ||
        !['dark', 'paper'].every(theme => Object.hasOwn(pair, theme) &&
          typeof pair[theme] === 'string' && /^#[0-9a-f]{6}$/i.test(pair[theme]))) {
      throw Error(key + ' requires dark and paper colors in #RRGGBB format.');
    }
    out[key] = { dark: pair.dark, paper: pair.paper };
  }
  return out;
}

function optionalText(source, fields) {
  const result = {};
  for (const key of fields) if (source && Object.hasOwn(source, key)) {
    if (typeof source[key] !== 'string') throw new Error(key + ' must be Markdown text');
    if (workingDocument(source[key])) throw new Error('Private editorial material cannot be published.');
    result[key] = source[key];
  }
  return result;
}
const libraryItem = (x) => ({ id: x.id, name: x.name || x.id, kind: x.kind || 'img', src: x.src, ...optionalText(x, ['caption']) });
const GROUP_FIELDS = ['name', 'order', 'hidden', 'intro'];   // intro: the section's own paragraph (kept in sections.json)

export const clone = (x) => JSON.parse(JSON.stringify(x));
export const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function norm(t) {
  t = String(t || '').normalize('NFKC').toLowerCase()
    .replace(/&amp;/g, '&').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  return t.replace(/[^a-z0-9&]+/g, ' ').trim();
}
export function slug(s) {
  return String(s || '').normalize('NFKD').toLowerCase().replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '') || 'piece';
}

export function emptyDoc() {
  return { groups: [], pieces: [], connections: [], art: { library: [], assign: { type: {}, group: {} }, gallery: [] }, site: { intro: '', featured: [] }, investigations: { intro: '', entries: [] } };
}

export function newPiece(id) {
  return { id, title: '', desc: '', group: null, type: null, state: 'draft', art: [], img: null, locked: false, bodyText: '' };
}

export const piece = (doc, id) => doc.pieces.find((p) => p.id === id);
export const conn = (doc, id) => doc.connections.find((c) => c.id === id);
export const artItem = (doc, id) => doc.art.library.find((a) => a.id === id);
export const group = (doc, id) => doc.groups.find((g) => g.id === id);
// Only legacy board layouts need a category. Core pieces can remain ungrouped.
export const defaultPieceGroup = (doc) => doc.groups.filter((g) => !g.hidden).sort((a,b) => a.order - b.order)[0]?.id ?? null;

function pieceExtras(p) {
  const out = {};
  if ('tags' in p) {
    const tags = normalizeTags(p.tags);
    if (tags.length) out.tags = tags;
  }
  if (p.corePreview != null) {
    if (typeof p.corePreview !== 'string') throw new Error('Core preview must be text');
    out.corePreview = p.corePreview;
  }
  if (p.coreOrder != null) {
    if (!Number.isFinite(p.coreOrder) || p.coreOrder <= 0) throw new Error('Core order must be a positive number');
    out.coreOrder = p.coreOrder;
  }
  return out;
}

export function uniquePieceId(doc, base, taken = []) {
  let id = slug(base), n = 2;
  const used = new Set([...doc.pieces.map((p) => p.id), ...taken]);
  while (used.has(id)) id = `${slug(base)}-${n++}`;
  return id;
}
export function nextConnId(doc, taken = []) {
  let max = 0;
  for (const id of [...doc.connections.map((c) => c.id), ...taken]) {
    const m = /^lk-(\d+)$/.exec(id); if (m) max = Math.max(max, +m[1]);
  }
  return 'lk-' + String(max + 1).padStart(3, '0');
}

// ---------- loading ----------
// files: {groups, pieces, connections, art, site} parsed JSON (or null), bodies {id: markdown}
export function docFromFiles({ groups, pieces, connections, art, site, sections, featured, investigations, bodies = {} }) {
  const intros = (sections && typeof sections.intros === 'object' && sections.intros) || {};
  const doc = emptyDoc();
  if (investigations != null) {
    doc.investigations = editorBoard(clone(investigations));
  }
  doc.groups = (groups || []).map((g) => ({ id: g.id, name: g.name || g.id, order: g.order ?? 0, accent: g.accent || 'orange', art: g.art ?? null, hidden: !!g.hidden, intro: typeof intros[g.id] === 'string' ? intros[g.id] : '' }));
  const a = art || {};
  doc.art.library = (a.library || []).map(libraryItem);
  doc.art.assign.type = { ...((a.assign || {}).type || {}) };
  doc.art.assign.group = { ...((a.assign || {}).group || {}) };
  for (const g of doc.groups) if (g.art && !doc.art.assign.group[g.id]) doc.art.assign.group[g.id] = g.art;
  doc.art.gallery = [...(a.gallery || [])];
  const assignPiece = (a.assign || {}).piece || {};
  for (const p of pieces || []) {
    const q = newPiece(p.id);
    Object.assign(q, {
      title: p.title || '', desc: p.desc || '', group: p.group ?? null, type: p.type ?? null,
      state: STATES.includes(p.state) ? p.state : 'seed', img: p.img ?? null, locked: !!p.locked,
      art: [...(assignPiece[p.id] || p.art || [])], bodyText: bodies[p.id] || '',
      ...pieceExtras(p),
    });
    if (p.cipher) q.cipher = p.cipher;
    doc.pieces.push(q);
  }
  doc.connections = (connections || []).map((c) => ({ id: c.id, ends: [...c.ends], text: c.text || '', label: c.label || '', state: c.state === 'draft' ? 'draft' : 'live', quotes: { ...(c.quotes || {}) } }));
  doc.site = { intro: '', ...siteSettings(site), featured: (Array.isArray((featured || {}).pieces) ? featured.pieces : []).filter((id) => typeof id === 'string') };
  return doc;
}

// ---------- ops ----------
function checkPieceSet(doc, set, selfId, errs, isCreate) {
  for (const k of Object.keys(set)) if (!PIECE_FIELDS.includes(k)) errs.push(`unknown piece field "${k}"`);
  try { pieceExtras(set); } catch (e) { errs.push(e.message); }
  if (isCreate && !String(set.title || '').trim()) errs.push('a new piece needs a title');
  if ('title' in set) {
    if (typeof set.title !== 'string' || !set.title.trim()) errs.push('title must be non-empty text');
    else {
      const n = norm(set.title);
      const dup = doc.pieces.find((p) => p.id !== selfId && norm(p.title) === n);
      if (dup) errs.push(`duplicate title: same as piece "${dup.id}"`);
    }
  }
  if ('desc' in set && typeof set.desc !== 'string') errs.push('desc must be text');
  if ('body' in set && typeof set.body !== 'string') errs.push('body must be Markdown text');
  if ('group' in set && set.group !== null && !doc.groups.some((g) => g.id === set.group)) errs.push(`bad group "${set.group}" (not in groups.json)`);
  if ('type' in set && set.type !== null && !TYPES.includes(set.type)) errs.push(`bad type "${set.type}" (one of ${TYPES.join(', ')})`);
  if ('state' in set && !STATES.includes(set.state)) errs.push(`bad state "${set.state}" (seed, draft or live)`);
  if ('img' in set && set.img !== null && !IMG_RE.test(String(set.img))) errs.push(`bad image filename "${set.img}" (blawg/img/<plain-name>.jpg|png)`);
  if ('art' in set) {
    if (!Array.isArray(set.art)) errs.push('art must be a list of art ids');
    else for (const a of set.art) if (!artItem(doc, a)) errs.push(`unknown art id "${a}"`);
  }
}
function checkConnSet(doc, set, errs, isCreate) {
  for (const k of Object.keys(set)) if (!CONN_FIELDS.includes(k)) errs.push(`unknown connection field "${k}"`);
  if (isCreate && !('ends' in set)) errs.push('a connection needs ends');
  if ('ends' in set) {
    if (!Array.isArray(set.ends) || set.ends.length < 2) errs.push('a connection needs 2 or more ends');
    else {
      if (new Set(set.ends).size !== set.ends.length) errs.push('a connection end is listed twice');
      for (const e of set.ends) if (!piece(doc, e)) errs.push(`connection to unknown or deleted piece "${e}"`);
    }
  }
  if ('text' in set && typeof set.text !== 'string') errs.push('text must be text (empty is allowed)');
  if ('label' in set && typeof set.label !== 'string') errs.push('label must be text');
  if ('state' in set && !CONN_STATES.includes(set.state)) errs.push(`bad connection state "${set.state}" (draft or live)`);
  if ('quotes' in set && (typeof set.quotes !== 'object' || set.quotes === null || Array.isArray(set.quotes))) errs.push('quotes must be an object {pieceId: "exact passage"}');
}

// Anchored passages: each quote must occur verbatim in that end's current body.
// Blocks (errors) when the piece has text and the passage is not in it; warns when the piece is locked or has no text yet.
export function quoteCheck(doc, c) {
  const errors = [], warnings = [];
  for (const [pid, q] of Object.entries(c.quotes || {})) {
    if (!c.ends.includes(pid)) { errors.push(`quote for "${pid}", which is not an end of ${c.id}`); continue; }
    if (typeof q !== 'string' || !q.trim()) { errors.push(`quote for "${pid}" must be non-empty text`); continue; }
    const p = piece(doc, pid);
    if (!p) continue;
    const body = p.bodyText || '';
    if (p.locked) warnings.push(`quote for "${pid}" can't be checked: the essay is locked`);
    else if (!body.trim()) warnings.push(`quote for "${pid}" can't be checked yet: the piece has no body`);
    else if (!body.includes(q)) errors.push(`quote for "${pid}" is not found verbatim in its body`);
  }
  return { errors, warnings };
}

// Promotion is an atomic shortcut. Expand it before preview, export or rebase so it never
// silently copies changed source text or replaces a draft a second time.
export function promotionOps(doc, id, options = {}) {
  const ops = promotion(doc, id, options, norm, uniquePieceId);
  const trial = applyOps(doc, ops);
  if (trial.errorCount) throw new Error(trial.results.flatMap((r) => r.errors).join(' '));
  return ops;
}

// Apply one op to doc in place. Returns {errors, cascaded:[{kind,id,what}]}. Nothing changes when there are errors.
export function applyOp(doc, op, files = {}) {
  const errors = [], cascaded = [], warnings = [];
  if (!op || typeof op !== 'object') return { errors: ['op is not an object'], cascaded };
  const { kind } = op;
  const set = op.set || {};
  if (workingDocument(JSON.stringify(set))) return { errors: ['Private editorial material cannot be imported.'], cascaded };
  if (kind === 'investigation' || kind === 'investigations') {
    try {
      if (op.op === 'promote' && kind === 'investigation') {
        if (Object.keys(op).some((k) => !['op', 'kind', 'id', 'set'].includes(k))) throw new Error('Unknown promotion field');
        const expanded = promotionOps(doc, op.id, op.set);
        for (const change of expanded) applyOp(doc, change, files);
        return { errors, cascaded, expanded };
      }
      if (!['create', 'update', 'delete'].includes(op.op)) throw new Error('Invalid investigation operation');
      changeInvestigation(doc, op);
    } catch (e) { errors.push(e.message); }
    return { errors, cascaded };
  }
  if (op.op === 'assign') {
    if (kind !== 'art') errors.push('assign only works on kind "art"');
    if (!ART_TARGETS.includes(op.target)) errors.push(`bad assign target "${op.target}" (piece, type, group or gallery)`);
    if (!Array.isArray(op.art)) errors.push('assign needs an "art" list');
    else for (const a of op.art) if (!artItem(doc, a)) errors.push(`unknown art id "${a}"`);
    if (op.target === 'piece' && !piece(doc, op.key)) errors.push(`unknown piece id "${op.key}"`);
    if (op.target === 'type' && !TYPES.includes(op.key)) errors.push(`bad type "${op.key}"`);
    if (op.target === 'group' && !doc.groups.some((g) => g.id === op.key)) errors.push(`unknown group "${op.key}"`);
    if ((op.target === 'type' || op.target === 'group') && Array.isArray(op.art) && op.art.length > 1) errors.push(`a ${op.target} default takes one art id`);
    if (errors.length) return { errors, cascaded };
    if (op.target === 'piece') piece(doc, op.key).art = [...op.art];
    else if (op.target === 'gallery') doc.art.gallery = [...new Set(op.art)];
    else {
      const m = doc.art.assign[op.target];
      if (op.art.length) m[op.key] = op.art[0]; else delete m[op.key];
    }
    return { errors, cascaded };
  }
  if (!['create', 'update', 'delete'].includes(op.op)) return { errors: [`bad op "${op.op}" (create, update, delete or assign)`], cascaded };
  if (!['piece', 'connection', 'art', 'group', 'site'].includes(kind)) return { errors: [`bad kind "${kind}" (piece, connection, art, group or site)`], cascaded };
  if (kind === 'site') {
    if (op.op !== 'update') return { errors: ['site only takes update'], cascaded };
    if (typeof op.set !== 'object' || op.set === null || Array.isArray(op.set)) return { errors: ['missing "set" object'], cascaded };
    for (const k of Object.keys(set)) if (!Object.hasOwn(SITE_TEXT, k) && !Object.hasOwn(SITE_COLORS, k) && k !== 'featured') errors.push(`unknown site field "${k}"`);
    let settings;
    try { settings = siteSettings(set, true); } catch (e) { errors.push(e.message); }
    if ('featured' in set) {
      if (!Array.isArray(set.featured)) errors.push('featured must be a list of piece ids');
      else for (const id of set.featured) if (!piece(doc, id)) errors.push(`featured: unknown piece id "${id}"`);
    }
    if (errors.length) return { errors, cascaded };
    for (const [field, value] of Object.entries(settings)) {
      if (value === null) delete doc.site[field];
      else doc.site[field] = value;
    }
    if ('featured' in set) doc.site.featured = [...new Set(set.featured)];
    return { errors, cascaded };
  }
  if (typeof op.id !== 'string' || !(kind === 'art' ? ART_ID_RE : ID_RE).test(op.id)) errors.push(kind === 'art' ? `bad art id "${op.id}"` : `bad id "${op.id}" (lowercase slug a-z 0-9 -)`);
  if (op.op !== 'delete' && (typeof op.set !== 'object' || op.set === null || Array.isArray(op.set))) errors.push('missing "set" object');
  if (errors.length) return { errors, cascaded };

  if (kind === 'group') {
    const have = group(doc, op.id);
    if (op.op === 'delete') {
      if (!have) return { errors: [`unknown group "${op.id}"`], cascaded };
      const n = doc.pieces.filter((p) => p.group === op.id).length;
      if (n) return { errors: [`category "${have.name}" still has ${n} piece${n > 1 ? 's' : ''}; move or delete them first`], cascaded };
      doc.groups = doc.groups.filter((g) => g !== have);
      delete doc.art.assign.group[op.id];
      return { errors, cascaded };
    }
    for (const k of Object.keys(set)) if (!GROUP_FIELDS.includes(k)) errors.push(`unknown group field "${k}"`);
    if (op.op === 'create' && have) errors.push(`group id "${op.id}" already exists`);
    if (op.op === 'update' && !have) return { errors: [`unknown group "${op.id}"`], cascaded };
    if (op.op === 'create' || 'name' in set) {
      if (typeof set.name !== 'string' || !set.name.trim()) errors.push('a category needs a name');
      else if (doc.groups.some((g) => g.id !== op.id && norm(g.name) === norm(set.name))) errors.push(`duplicate category name "${set.name.trim()}"`);
    }
    if ('order' in set && !Number.isFinite(set.order)) errors.push('order must be a number');
    if ('hidden' in set && typeof set.hidden !== 'boolean') errors.push('hidden must be true or false');
    if ('intro' in set && typeof set.intro !== 'string') errors.push('intro must be text');
    if (errors.length) return { errors, cascaded };
    const s2 = clone(set); if ('name' in s2) s2.name = s2.name.trim();
    if (have) Object.assign(have, s2);
    else doc.groups.push({ id: op.id, name: s2.name, order: Number.isFinite(s2.order) ? s2.order : Math.max(0, ...doc.groups.map((g) => g.order)) + 1, accent: 'orange', art: null, hidden: !!s2.hidden, intro: s2.intro || '' });
    return { errors, cascaded };
  }

  if (kind === 'piece') {
    const have = piece(doc, op.id);
    if (op.op === 'create') {
      if (op.id === 'investigations') errors.push('The id "investigations" is reserved for the Investigations page');
      if (have) errors.push(`id "${op.id}" already exists`);
      checkPieceSet(doc, set, op.id, errors, true);
      if (set.img && !files[set.img] && !(doc._knownFiles || []).includes(set.img)) errors.push(`image "${set.img}" is not in the repo or this changeset`);
      if (errors.length) return { errors, cascaded };
      const p = newPiece(op.id);
      assignPiece(p, set);
      if (!('state' in set)) p.state = 'draft';
      doc.pieces.push(p);
    } else if (op.op === 'update') {
      if (!have) return { errors: [`unknown piece id "${op.id}"`], cascaded };
      checkPieceSet(doc, set, op.id, errors, false);
      if (set.img && !files[set.img] && !(doc._knownFiles || []).includes(set.img) && set.img !== have.img) errors.push(`image "${set.img}" is not in the repo or this changeset`);
      if ('body' in set && have.locked) errors.push('piece is locked; its body is ciphertext and is not edited here');
      if (errors.length) return { errors, cascaded };
      const trial = { ...clone(have) }; assignPiece(trial, set);
      const d2 = { ...doc, pieces: doc.pieces.map((p) => (p === have ? trial : p)) };
      for (const c of doc.connections) if (c.quotes && c.quotes[op.id]) {
        const qc = quoteCheck(d2, { ...c, quotes: { [op.id]: c.quotes[op.id] } });
        for (const m of qc.errors) warnings.push(`connection ${c.id}: ${m} (fix the passage before publishing it)`);
      }
      assignPiece(have, set);
      return { errors, cascaded, warnings };
    } else {
      if (!have) return { errors: [`unknown piece id "${op.id}" (already deleted?)`], cascaded };
      doc.pieces = doc.pieces.filter((p) => p !== have);
      for (const e of doc.investigations?.entries || []) {
        if (!e.links.some((l) => l.id === op.id)) continue;
        e.links = e.links.filter((l) => l.id !== op.id);
        if (!e.links.length && !e.body.trim() && !e.video && !e.demo) e.state = 'draft';
        cascaded.push({ kind: 'investigation', id: e.id, what: 'link removed' });
      }
      for (const c of [...doc.connections]) {
        if (!c.ends.includes(op.id)) continue;
        const ends = c.ends.filter((e) => e !== op.id);
        if (ends.length < 2) { doc.connections = doc.connections.filter((x) => x !== c); cascaded.push({ kind: 'connection', id: c.id, what: 'deleted' }); }
        else { c.ends = ends; if (c.quotes) delete c.quotes[op.id]; cascaded.push({ kind: 'connection', id: c.id, what: 'end removed' }); }
      }
    }
    return { errors, cascaded };
  }
  if (kind === 'connection') {
    const have = conn(doc, op.id);
    if (op.op === 'create') {
      if (have) errors.push(`connection id "${op.id}" already exists`);
      checkConnSet(doc, set, errors, true);
      if (errors.length) return { errors, cascaded };
      const c = { id: op.id, ends: [...set.ends], text: set.text || '', label: set.label || '', state: set.state || 'draft', quotes: clone(set.quotes || {}) };
      const qc = quoteCheck(doc, c); if (qc.errors.length) return { errors: qc.errors, cascaded };
      doc.connections.push(c);
      return { errors, cascaded, warnings: qc.warnings };
    } else if (op.op === 'update') {
      if (!have) return { errors: [`unknown connection id "${op.id}"`], cascaded };
      checkConnSet(doc, set, errors, false);
      if (errors.length) return { errors, cascaded };
      const c = { ...clone(have), ...clone(set) };
      // only check the passages this op touches: new or changed ones, and ones whose piece is no longer an end.
      // Unchanged passages on pieces that are still ends are not re-checked.
      const touched = Object.fromEntries(Object.entries(c.quotes || {}).filter(([pid, q]) => q !== (have.quotes || {})[pid] || !c.ends.includes(pid)));
      const qc = ('quotes' in set || 'ends' in set) ? quoteCheck(doc, { ...c, quotes: touched }) : { errors: [], warnings: [] };
      if (qc.errors.length) return { errors: qc.errors, cascaded };
      Object.assign(have, clone(set));
      return { errors, cascaded, warnings: qc.warnings };
    } else {
      if (!have) return { errors: [`unknown connection id "${op.id}" (already deleted?)`], cascaded };
      doc.connections = doc.connections.filter((c) => c !== have);
    }
    return { errors, cascaded };
  }
  // art library (extension: see SCHEMA-editor-notes.md)
  const have = artItem(doc, op.id);
  if (op.op === 'create' || op.op === 'update') {
    for (const k of Object.keys(set)) if (!ART_FIELDS.includes(k)) errors.push(`unknown art field "${k}"`);
    try { optionalText(set, ['caption']); } catch (e) { errors.push(e.message); }
    if (op.op === 'create' && have) errors.push(`art id "${op.id}" already exists`);
    if (op.op === 'update' && !have) return { errors: [`unknown art id "${op.id}"`], cascaded };
    const k = set.kind ?? have?.kind;
    if (!['ascii', 'img'].includes(k)) errors.push(`bad art kind "${k}" (ascii or img)`);
    const src = set.src ?? have?.src;
    if (k === 'ascii' && !ASCII_RE.test(String(src))) errors.push(`bad ascii src "${src}" (assets/ascii/<plain-name>.js, optional #Export.key)`);
    if (k === 'img' && !ART_IMG_RE.test(String(src))) errors.push(`bad art filename "${src}" (blawg/art/<plain-name>.jpg|png)`);
    if (k === 'img' && 'src' in set && !files[src] && !(doc._knownFiles || []).includes(src)) errors.push(`art file "${src}" is not in the repo or this changeset`);
    if (errors.length) return { errors, cascaded };
    if (have) Object.assign(have, clone(set));
    else doc.art.library.push(libraryItem({ id: op.id, ...set }));
    return { errors, cascaded };
  }
  if (!have) return { errors: [`unknown art id "${op.id}"`], cascaded };
  doc.art.library = doc.art.library.filter((a) => a !== have);
  for (const p of doc.pieces) if (p.art.includes(op.id)) { p.art = p.art.filter((a) => a !== op.id); cascaded.push({ kind: 'piece', id: p.id, what: 'art removed' }); }
  for (const t of ['type', 'group']) for (const [k, v] of Object.entries(doc.art.assign[t])) if (v === op.id) delete doc.art.assign[t][k];
  doc.art.gallery = doc.art.gallery.filter((a) => a !== op.id);
  return { errors, cascaded };
}

function assignPiece(p, set) {
  for (const [k, v] of Object.entries(set)) {
    if (k === 'body') p.bodyText = v;
    else if (k === 'art') p.art = [...v];
    else if (k === 'tags' || k === 'coreOrder' || k === 'corePreview') {
      const extra = pieceExtras({ [k]: v });
      if (k in extra) p[k] = extra[k]; else delete p[k];
    }
    else p[k] = v;
  }
}

// Apply a list of ops to a copy. results[i] = {errors, cascaded}
export function applyOps(doc, ops, files = {}) {
  const d = clone(doc);
  d._knownFiles = doc._knownFiles || [];
  const results = ops.map((op) => applyOp(d, op, files));
  for (const r of results) r.warnings = r.warnings || [];
  const expanded = results.flatMap((r, i) => r.expanded || [ops[i]]);
  return { doc: d, results, ops: expanded, errorCount: results.reduce((n, r) => n + r.errors.length, 0) };
}

// ---------- pictures inside a text ----------
// A picture in a body or an intro is ![words](img/<plain-name>.jpg|png): the path as the blog page sees it. Returns repo paths (blawg/img/...).
const TEXT_IMG_RE = /!\[[^\]]*\]\((img\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|png))\)/g;
export function textImages(text) {
  const out = [];
  for (const m of String(text || '').matchAll(TEXT_IMG_RE)) if (!out.includes('blawg/' + m[1])) out.push('blawg/' + m[1]);
  return out;
}
// every picture any text in the document shows
export function docTextImages(doc, includeDrafts = false) {
  const out = new Set();
  const board = doc.investigations;
  if (board) {
    for (const p of textImages(board.intro)) out.add(p);
    for (const e of board.entries) if (includeDrafts || e.state === 'live') {
      for (const p of textImages(e.body)) out.add(p);
      for (const p of textImages(e.excerpt)) out.add(p);
    }
  }
  const texts = [...Object.keys(SITE_TEXT).map((k) => siteText(doc.site, k)), ...doc.art.library.map((a) => a.caption),
    ...doc.groups.map((g) => g.intro), ...doc.pieces.flatMap((p) => [p.bodyText, p.desc, p.corePreview])];
  for (const t of texts) for (const p of textImages(t)) out.add(p);
  return [...out];
}

// ---------- links inside a body ----------
const PIECE_LINK_RE = /\[([^\]]+)\]\(piece:([a-z0-9-]+)\)/g;
export function pieceLinks(body) {
  const out = [];
  for (const m of String(body || '').matchAll(PIECE_LINK_RE)) out.push({ words: m[1], id: m[2] });
  return out;
}
// Ops that keep connections in step with a piece's body: one connection per linked piece,
// and no anchored passage that is no longer in the text. Apply them after the op that sets the body.
export function linkOps(doc, pieceId, body) {
  const ops = [], taken = [], seen = new Set();
  for (const { words, id } of pieceLinks(body)) {
    if (id === pieceId || seen.has(id) || !piece(doc, id)) continue;
    seen.add(id);
    if (doc.connections.some((c) => c.ends.includes(pieceId) && c.ends.includes(id))) continue;
    const cid = nextConnId(doc, taken); taken.push(cid);
    ops.push({ op: 'create', kind: 'connection', id: cid, set: { ends: [pieceId, id], text: '', label: '', state: 'live', quotes: words.trim() ? { [pieceId]: words } : {} } });
  }
  for (const c of doc.connections) {
    const q = (c.quotes || {})[pieceId];
    if (q && !String(body || '').includes(q)) { const quotes = { ...c.quotes }; delete quotes[pieceId]; ops.push({ op: 'update', kind: 'connection', id: c.id, set: { quotes } }); }
  }
  return ops;
}

// ---------- import ----------
export function parseFrontMatter(text) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error('Markdown import needs a front-matter header between --- lines (title, group, type, state).');
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const k = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(line);
    if (!k) throw new Error(`can't read header line "${line}"`);
    let v = k[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    meta[k[1].toLowerCase()] = v === 'null' || v === '' ? null : v;
  }
  return { meta, body: m[2] };
}

export function mdToChangeset(text, doc) {
  const { meta, body } = parseFrontMatter(text);
  if (meta.kind === 'site' || meta.kind === 'art') {
    const value = body.replace(/^\r?\n/, '');
    if (meta.kind === 'site') {
      if (!Object.hasOwn(SITE_TEXT, meta.field) || Object.keys(meta).some((k) => !['kind', 'field'].includes(k))) {
        throw new Error('For site text, use kind: site and field: intro, tvIntro or browseIntro.');
      }
      return changeset([{ op: 'update', kind: 'site', set: { [meta.field]: value } }]);
    }
    if (!meta.id || Object.keys(meta).some((k) => !['kind', 'id'].includes(k))) throw new Error('An artwork caption needs kind: art and the exact artwork id.');
    return changeset([{ op: 'update', kind: 'art', id: meta.id, set: { caption: value } }]);
  }
  if ('tags' in meta) meta.tags = (meta.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
  if (meta.kind === 'investigation') {
    const { kind, id = slug(meta.title), ...set } = meta;
    if (set.question === 'true' || set.question === 'false') set.question = set.question === 'true';
    if ('previewonly' in set) {
      if (!['true','false'].includes(set.previewonly)) throw Error('previewOnly must be true or false');
      set.previewOnly = set.previewonly === 'true';
      delete set.previewonly;
    }
    if (typeof set.planned === 'string') set.planned = set.planned.split(',').map((s) => s.trim());
    if ('order' in set) set.order = Number(set.order);
    set.body = body.replace(/^\r?\n/, '');
    const op = meta.id && investigation(doc, id) ? 'update' : 'create';
    return changeset([{ op, kind, id, set }]);
  }
  if ('corepreview' in meta) {
    meta.corePreview = meta.corepreview ?? '';
    delete meta.corepreview;
  }
  if ('coreorder' in meta) {
    meta.coreOrder = meta.coreorder == null ? null : Number(meta.coreorder);
    delete meta.coreorder;
  }
  if (meta.kind === 'piece') delete meta.kind;
  const set = {};
  for (const k of ['title', 'desc', 'group', 'type', 'state']) if (k in meta) set[k] = k === 'desc' ? meta[k] || '' : meta[k];
  for (const k of Object.keys(meta)) if (!['title', 'desc', 'group', 'type', 'state', 'id'].includes(k)) set[k] = meta[k]; // flagged by validation
  set.body = body.replace(/^\r?\n/, '');
  let id = meta.id, op = 'create';
  if (id && piece(doc, id)) op = 'update';
  else if (!id) {
    const same = doc.pieces.find((p) => norm(p.title) === norm(meta.title));
    if (same) { id = same.id; op = 'update'; } else id = uniquePieceId(doc, meta.title || 'piece');
  }
  return { changeset: 1, author: 'waleed', note: 'from a .md file', ops: [{ op, kind: 'piece', id, set }] };
}

export function parseImport(text, filename = '') {
  const t = String(text || '').trim();
  if (workingDocument(t)) throw new Error('Private editorial material cannot be imported.');
  if (/\.md$/i.test(filename) || t.startsWith('---')) return { kind: 'md', text };
  let cs;
  try { cs = JSON.parse(t); } catch (e) { throw new Error('Not valid JSON and not a .md with front matter: ' + e.message); }
  return { kind: 'json', changeset: cs };
}

// Top-level changeset problems (not per op)
export function checkChangeset(cs) {
  const errs = [];
  if (!cs || typeof cs !== 'object' || Array.isArray(cs)) return ['changeset must be a JSON object'];
  if (cs.changeset !== 1) errs.push('"changeset" must be 1');
  if (!Array.isArray(cs.ops)) errs.push('"ops" must be a list');
  if (cs.author !== undefined && !AUTHORS.includes(cs.author)) errs.push(`bad author "${cs.author}" (waleed, claude or warb)`);
  for (const k of Object.keys(cs)) if (!['changeset', 'author', 'note', 'ops', 'files'].includes(k)) errs.push(`unknown top-level key "${k}"`);
  if (cs.files !== undefined) {
    if (!cs.files || typeof cs.files !== 'object' || Array.isArray(cs.files)) errs.push('"files" must be an object of path: base64');
    else for (const [p, v] of Object.entries(cs.files)) {
      if (!IMG_RE.test(p) && !ART_IMG_RE.test(p)) errs.push(`bad filename "${p}" (blawg/img|art/<plain-name>.jpg|png)`);
      if (typeof v !== 'string') errs.push(`file "${p}" must be base64 text`);
      else if (v.length * 0.75 > MAX_IMG_BYTES + 4) errs.push(`file "${p}" is over 400KB`);
    }
  }
  return errs;
}

// ---------- diff ----------
const label = (p) => (p && (p.title || p.id)) || '';
export function diff(a, b, cascaded = []) {
  const out = [];
  const cas = new Set(cascaded.map((c) => `${c.kind}:${c.id}`));
  const fieldDiff = (x, y, fields) => fields.filter((f) => !eq(x[f], y[f])).map((f) => ({ f: f === 'bodyText' ? 'body' : f, old: x[f], new: y[f] }));
  const pf = ['title', 'desc', 'group', 'type', 'state', 'img', 'art', 'bodyText', 'tags', 'coreOrder', 'corePreview'];
  const before = a.investigations || { intro: '', entries: [] };
  const after = b.investigations || { intro: '', entries: [] };
  if (before.intro !== after.intro) out.push({ sign: '~', kind: 'investigations', id: 'intro', label: 'Investigations intro', fields: fieldDiff(before, after, ['intro']) });
  const previous = new Map(before.entries.map((e) => [e.id, e]));
  for (const e of after.entries) {
    const old = previous.get(e.id);
    const fields = fieldDiff(old || {}, e, investigationFields).filter((x) => old || (!eq(x.new, '') && !eq(x.new, [])));
    if (fields.length) out.push({ sign: old ? '~' : '+', kind: 'investigation', id: e.id, label: e.title, fields, cascaded: cas.has('investigation:' + e.id) });
    previous.delete(e.id);
  }
  for (const e of previous.values()) out.push({ sign: '-', kind: 'investigation', id: e.id, label: e.title, fields: [] });
  for (const p of b.pieces) {
    const o = piece(a, p.id);
    if (!o) out.push({ sign: '+', kind: 'piece', id: p.id, label: label(p), fields: fieldDiff({}, p, pf).filter((x) => !eq(x.new, '') && !eq(x.new, [])) });
    else { const fs = fieldDiff(o, p, pf); if (fs.length) out.push({ sign: '~', kind: 'piece', id: p.id, label: label(p), fields: fs }); }
  }
  for (const p of a.pieces) if (!piece(b, p.id)) out.push({ sign: '-', kind: 'piece', id: p.id, label: label(p), fields: [] });
  const cf = ['ends', 'text', 'label', 'state', 'quotes'];
  const clabel = (d, c) => c.ends.map((e) => label(piece(d, e)) || e).join(' ⇄ ');
  for (const c of b.connections) {
    const o = conn(a, c.id);
    if (!o) out.push({ sign: '+', kind: 'connection', id: c.id, label: clabel(b, c), fields: fieldDiff({}, c, cf).filter((x) => !eq(x.new, {})) });
    else { const fs = fieldDiff(o, c, cf); if (fs.length) out.push({ sign: '~', kind: 'connection', id: c.id, label: clabel(b, c), fields: fs, cascaded: cas.has(`connection:${c.id}`) }); }
  }
  for (const c of a.connections) if (!conn(b, c.id)) out.push({ sign: '-', kind: 'connection', id: c.id, label: clabel(a, c), fields: [], cascaded: cas.has(`connection:${c.id}`) });
  for (const x of b.art.library) {
    const o = artItem(a, x.id);
    if (!o) out.push({ sign: '+', kind: 'art', id: x.id, label: x.name, fields: fieldDiff({}, x, ART_FIELDS) });
    else { const fs = fieldDiff(o, x, ART_FIELDS); if (fs.length) out.push({ sign: '~', kind: 'art', id: x.id, label: x.name, fields: fs }); }
  }
  for (const x of a.art.library) if (!artItem(b, x.id)) out.push({ sign: '-', kind: 'art', id: x.id, label: x.name, fields: [] });
  for (const t of ['type', 'group']) {
    const keys = new Set([...Object.keys(a.art.assign[t]), ...Object.keys(b.art.assign[t])]);
    for (const k of keys) if (!eq(a.art.assign[t][k], b.art.assign[t][k])) out.push({ sign: '~', kind: 'assign', id: `${t}:${k}`, label: `${t} default: ${k}`, fields: [{ f: 'art', old: a.art.assign[t][k] ?? null, new: b.art.assign[t][k] ?? null }] });
  }
  if (!eq(a.art.gallery, b.art.gallery)) out.push({ sign: '~', kind: 'assign', id: 'gallery', label: 'gallery', fields: [{ f: 'gallery', old: a.art.gallery, new: b.art.gallery }] });
  for (const g of b.groups) {
    const o = group(a, g.id);
    if (!o) out.push({ sign: '+', kind: 'group', id: g.id, label: g.name, fields: fieldDiff({}, g, GROUP_FIELDS).filter((x) => !eq(x.new, false)) });
    else { const fs = fieldDiff(o, g, GROUP_FIELDS); if (fs.length) out.push({ sign: '~', kind: 'group', id: g.id, label: g.name, fields: fs }); }
  }
  for (const g of a.groups) if (!group(b, g.id)) out.push({ sign: '-', kind: 'group', id: g.id, label: g.name, fields: [] });
  for (const [f, label] of Object.entries(SITE_TEXT)) {
    const old = siteText(a.site, f), next = siteText(b.site, f);
    if (old !== next) out.push({ sign: '~', kind: 'site', id: f, label, fields: [{ f, old, new: next }] });
  }
  for (const [f, label] of Object.entries(SITE_COLORS)) {
    const old = a.site?.[f] ?? null, next = b.site?.[f] ?? null;
    if (!eq(old, next)) out.push({ sign: '~', kind: 'site', id: f, label, fields: [{ f, old, new: next }] });
  }
  const fa = (a.site || {}).featured || [], fb = (b.site || {}).featured || [];
  if (!eq(fa, fb)) out.push({ sign: '~', kind: 'site', id: 'featured', label: 'featured on the portfolio', fields: [{ f: 'featured', old: fa, new: fb }] });
  return out;
}

export function summarize(entries, fileCount = 0) {
  const n = {};
  for (const e of entries) { const k = `${e.sign}${e.kind}`; n[k] = (n[k] || 0) + 1; }
  const parts = Object.entries(n).map(([k, v]) => `${k[0]}${v} ${k.slice(1)}${v > 1 ? 's' : ''}`);
  if (fileCount) parts.push(`+${fileCount} file${fileCount > 1 ? 's' : ''}`);
  return parts.join(', ') || 'no changes';
}

// ---------- serialize: every piece is a plain file; hidden pieces are simply not shown by the reader ----------
// Same layout as the reader's data files (python json.dumps(indent=1, ensure_ascii=False) + newline), so diffs stay small.
const fmt = (x) => JSON.stringify(x, null, 1) + '\n';

export function serialize(doc) {
  const hasBody = (p) => !p.locked && !!p.bodyText.trim();
  const pieces = doc.pieces.map((p) => {
    const o = { id: p.id, title: p.title, desc: p.desc, group: p.group, type: p.type, state: p.state, art: [...p.art], img: p.img, locked: !!p.locked, body: hasBody(p) };
    if (p.locked && p.cipher) o.cipher = p.cipher;
    return { ...o, ...pieceExtras(p) };
  });
  const withQuotes = (o, c) => { if (c.quotes && Object.keys(c.quotes).length) o.quotes = { ...c.quotes }; return o; }; // only when set, so old files stay byte-identical
  const connections = doc.connections.map((c) => withQuotes({ id: c.id, ends: [...c.ends], text: c.text, label: c.label, state: c.state }, c));
  const assignPiece = {};
  for (const p of doc.pieces) if (p.art.length) assignPiece[p.id] = [...p.art];
  const art = { library: doc.art.library.map(libraryItem),
    assign: { piece: assignPiece, type: { ...doc.art.assign.type }, group: { ...doc.art.assign.group } }, gallery: [...doc.art.gallery] };
  const groups = [...doc.groups].sort((a, b) => a.order - b.order).map((g, i) => {
    const o = { id: g.id, name: g.name, order: i + 1, accent: i % 2 ? 'teal' : 'orange', art: doc.art.assign.group[g.id] ?? null };
    if (g.hidden) o.hidden = true;   // only when hidden, so the file stays byte-identical until a category is hidden
    return o;
  });
  const md = {};
  for (const p of doc.pieces) if (hasBody(p)) md[p.id] = p.bodyText.endsWith('\n') ? p.bodyText : p.bodyText + '\n';
  return {
    text: {
      [PATHS.pieces]: fmt(pieces),
      [PATHS.connections]: fmt(connections),
      [PATHS.art]: fmt(art),
      [PATHS.groups]: fmt(groups),
      [PATHS.site]: fmt(siteSettings(doc.site)),
      [PATHS.investigations]: fmt(publicInvestigations(doc)),
      [PATHS.featured]: fmt({ pieces: (doc.site.featured || []).filter((id) => piece(doc, id)) }),
      [PATHS.sections]: fmt({ intros: Object.fromEntries([...doc.groups].sort((a, b) => a.order - b.order).filter((g) => (g.intro || '').trim()).map((g) => [g.id, g.intro])) }),
    },
    md,
  };
}

// ---------- repo check: the rules every commit must pass (the file rules of tools/blawg/check_public.py) ----------
export function pathAllowed(p) {
  return typeof p === 'string' && /^blawg\/[a-z0-9][a-z0-9/._-]*$/.test(p) && !p.includes('..') && !p.includes('//') && !p.endsWith('/');
}
export function plainName(p) {
  // Full Entries use entry.<id>.html so an Entry and a Core piece can share an ID.
  if (/^blawg\/read\/entry\.[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(p)) return true;
  if (p.startsWith('blawg/pieces/')) return /^blawg\/pieces\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(p);
  if (p.startsWith('blawg/img/')) return IMG_RE.test(p);
  if (p.startsWith('blawg/art/')) return ART_IMG_RE.test(p);
  if (p.startsWith('blawg/data/')) return /^blawg\/data\/[a-z0-9-]+\.json$/.test(p);
  return /^blawg\/[a-z0-9/_-]+(\.[a-z0-9]+)?$/.test(p);
}

// Rules every commit must pass. files: {path: string (text) | {bytes:number} (binary)}. Returns a list of reasons; empty = OK.
export function privacyCheck(files) {
  const errs = [];
  for (const p of Object.keys(files)) {
    if (!pathAllowed(p)) errs.push(`refusing path outside blawg/: ${p}`);
    if (!p.startsWith('blawg/') || !plainName(p)) errs.push(`filename is not plain: ${p}`);
    if (/\.webp$/i.test(p)) errs.push(`.webp is not allowed: ${p}`);
    const f = files[p];
    if (workingDocument(f)) errs.push('Private editorial material in ' + p);
    if (f && typeof f === 'object' && f.bytes > MAX_IMG_BYTES) errs.push(`image over 400KB: ${p}`);
  }
  if (PATHS.site in files) {
    try {
      const site = JSON.parse(files[PATHS.site]);
      if (!site || typeof site !== 'object' || Array.isArray(site) || Object.keys(site).some((k) => !Object.hasOwn(SITE_TEXT, k) && !Object.hasOwn(SITE_COLORS, k))) throw new Error('Unknown site field');
      siteSettings(site);
    } catch (e) { errs.push('Invalid site.json: ' + e.message); }
  }
  if (PATHS.art in files) {
    try {
      const art = JSON.parse(files[PATHS.art]);
      if (!Array.isArray(art.library)) throw new Error('Missing library');
      for (const a of art.library) {
        if (Object.keys(a).some((k) => k !== 'id' && !ART_FIELDS.includes(k))) throw new Error('Unknown art field');
        optionalText(a, ['caption']);
      }
    } catch (e) { errs.push('Invalid art.json: ' + e.message); }
  }
  let pub = [];
  try { pub = JSON.parse(files[PATHS.pieces] || '[]'); } catch (e) { errs.push('pieces.json is not valid JSON'); }
  if (!Array.isArray(pub) || pub.some((p) => !p || typeof p !== 'object' || Array.isArray(p))) {
    errs.push('pieces.json must be a list of pieces');
    pub = [];
  }
  for (const p of pub) {
    if (Object.keys(p).some((k) => !PIECE_KEYS.has(k))) errs.push('Unexpected field in pieces.json');
    try {
      const extra = pieceExtras(p);
      if ('tags' in p && !eq(p.tags, extra.tags || [])) errs.push('Tags must be normalized in pieces.json');
      if ('coreOrder' in p && p.coreOrder == null) errs.push('Core order must be a positive number in pieces.json');
    } catch (e) { errs.push(e.message); }
  }
  const ids = new Map(pub.map((p) => [p.id, p]));
  if (ids.has('investigations')) errs.push('Reserved piece id "investigations"');
  if (PATHS.investigations in files) {
    try {
      const board = JSON.parse(files[PATHS.investigations]);
      validateBoard(board);
      const groups = JSON.parse(files[PATHS.groups] || '[]');
      const projected = publicInvestigations({ groups, pieces: pub, investigations: board });
      if (projected.intro !== board.intro || projected.entries.length !== board.entries.length ||
          projected.entries.some((e, i) => {
            const row = board.entries[i];
            return Object.keys(row).length !== Object.keys(e).length ||
              Object.keys(e).some(k => !eq(e[k],row[k]));
          })) {
        errs.push('Investigations contains drafts or unavailable links');
      }
    } catch (e) { errs.push('Invalid investigations.json: ' + e.message); }
  }
  for (const p of pub) if (!STATES.includes(p.state)) errs.push(`bad state in pieces.json: ${p.id}`);
  try {
    for (const c of JSON.parse(files[PATHS.connections] || '[]')) {
      if (!CONN_STATES.includes(c.state)) errs.push(`bad state in connections.json: ${c.id}`);
      for (const e of c.ends) if (!ids.has(e)) errs.push(`connection ${c.id} points at a piece that does not exist`);
      for (const [pid, q] of Object.entries(c.quotes || {})) {
        const md = files[PATHS.md(pid)];
        if (typeof md !== 'string' || !md.includes(q)) errs.push(`connection ${c.id}: the passage anchored in "${pid}" is not in its body`);
      }
    }
  } catch (e) { errs.push('connections.json is not valid JSON'); }
  for (const p of Object.keys(files)) {
    const m = /^blawg\/pieces\/(.+)\.md$/.exec(p);
    if (m && typeof files[p] === 'string' && !(ids.get(m[1]) || {}).body) errs.push(`body file for a piece that is not in pieces.json or has body:false: ${p}`);
  }
  return [...new Set(errs)];
}

// ---------- rebase (remote changed under us) ----------
function entity(doc, op) {
  if (op.kind === 'investigation') return investigation(doc, op.id);
  if (op.kind === 'investigations') return doc.investigations || { intro: '' };
  if (op.kind === 'piece') return piece(doc, op.id);
  if (op.kind === 'connection') return conn(doc, op.id);
  if (op.kind === 'art') return artItem(doc, op.id);
  if (op.kind === 'group') return group(doc, op.id);
  if (op.kind === 'site') return doc.site;
  return null;
}
function fieldOf(e, f) { return f === 'body' && 'bodyText' in e ? e.bodyText : e[f]; }
function assignValue(doc, op) {
  if (op.target === 'piece') { const p = piece(doc, op.key); return p ? p.art : undefined; }
  if (op.target === 'gallery') return doc.art.gallery;
  const v = doc.art.assign[op.target][op.key]; return v ? [v] : [];
}

// resolutions: {"<opIndex>:<field>": "mine"|"theirs"}. Returns {ops, conflicts, dropped}
export function rebase(oldBase, newBase, ops, resolutions = {}) {
  const conflicts = [], dropped = [], out = [];
  const created = new Set(), collisions = new Set();
  if (ops.some((op) => op.op === 'promote')) ops = applyOps(oldBase, ops).ops;
  ops.forEach((op, i) => {
    if (op.op === 'assign') {
      const o = assignValue(oldBase, op), t = assignValue(newBase, op);
      if (t === undefined) { dropped.push({ i, op, why: `piece ${op.key} is gone on the remote` }); return; }
      if (!eq(o, t) && !eq(op.art, t)) {
        const r = resolutions[`${i}:art`];
        if (!r) conflicts.push({ i, key: `${i}:art`, kind: 'assign', id: `${op.target}:${op.key}`, field: 'art', base: o, theirs: t, mine: op.art });
        else if (r === 'theirs') return;
      }
      out.push(op); return;
    }
    const oe = entity(oldBase, op), te2 = entity(newBase, op);
    const key = op.kind + ':' + op.id;
    if (op.op === 'create') {
      if (te2) { collisions.add(key); dropped.push({ i, op, why: `id ${op.id} now exists on the remote` }); }
      else { created.add(key); out.push(op); }
      return;
    }
    if (created.has(key)) { out.push(op); return; }
    if (collisions.has(key)) {
      dropped.push({ i, op, why: `local ${op.kind} ${op.id} could not be created` });
      return;
    }
    if (op.op === 'delete') { if (te2) out.push(op); return; }
    if (!te2) { dropped.push({ i, op, why: `${op.kind} ${op.id} was deleted on the remote` }); return; }
    if (!oe) { out.push(op); return; } // created by an earlier pending op
    const set = {};
    for (const [f, mine] of Object.entries(op.set || {})) {
      const o = fieldOf(oe, f), t = fieldOf(te2, f);
      // A Git checkout can use CRLF while the published Markdown uses LF.
      // Compare lines for body conflicts only. Keep every space and final line.
      const compare = value => f === 'body' && typeof value === 'string' ? value.replace(/\r\n/g,'\n') : value;
      if (!eq(compare(o), compare(t)) && !eq(compare(mine), compare(t))) {
        const r = resolutions[`${i}:${f}`];
        if (!r) { conflicts.push({ i, key: `${i}:${f}`, kind: op.kind, id: op.id || op.kind, field: f, base: o, theirs: t, mine }); set[f] = mine; }
        else if (r === 'mine') set[f] = mine;
      } else set[f] = mine;
    }
    if (Object.keys(set).length) out.push({ ...op, set });
  });
  return { ops: out, conflicts, dropped };
}

export function changeset(ops, files = {}, note = '') {
  const cs = { changeset: 1, author: 'waleed', note: note || 'exported from the blawg editor', ops: clone(ops) };
  if (Object.keys(files).length) cs.files = { ...files };
  return cs;
}
