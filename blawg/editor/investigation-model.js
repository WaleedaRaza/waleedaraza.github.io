// Investigations share the editor's operation log. Only the public projection leaves the editor.
export const sections = Object.freeze([
  'Recommendations & Favorites', 'Answers & Guides', 'Case Studies', 'Ideas & Arguments',
  'Thought Experiments', 'Experiments & Discoveries', 'Critiques & Reactions',
]);
export const investigationFields = ['title', 'section', 'body', 'order', 'state', 'planned', 'links', 'video', 'demo', 'question', 'previewOnly', 'tags', 'textFormat', 'excerpt'];
export const investigation = (doc, id) => doc.investigations?.entries.find((e) => e.id === id);
const validId = (s) => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);

function secureUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || /[\s\\<>"\x00-\x1f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch { return null; }
}

export function videoId(value) {
  const u = secureUrl(value);
  if (!u || u.port) return '';
  if (u.hostname === 'youtu.be') return /^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1] || '';
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(u.hostname)) return '';
  if (u.pathname === '/watch') {
    const ids = u.searchParams.getAll('v');
    return ids.length === 1 && /^[\w-]{11}$/.test(ids[0]) ? ids[0] : '';
  }
  return /^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1] || '';
}

export const validDemo = (value) => !!secureUrl(value);

// Reject accidental pastes of the private source, including the offline editor and its JSON export.
export function workingDocument(value) {
  if (typeof value !== 'string') return false;
  const raw = value.replace(/\\"|&quot;/g, '"').replace(/\\\//g, '/');
  return /blawg\.editorial\/\d|investigations-private-\d|private\s+working\s+copy|<script[^>]*\bid\s*=\s*["']seed["']|["'](?:inventory|shortlist|editorNote|editorialNotes|sourceRefs|sourceIds|insideId|legacyId|pieceRegister|legacyBoard)["']\s*:|["']refs["']\s*:\s*\[\s*\d/i.test(raw);
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function keys(x, allowed, name) {
  check(x && typeof x === 'object' && !Array.isArray(x), name + ' must be an object');
  for (const k of Object.keys(x)) check(allowed.includes(k), 'unknown ' + name + ' field "' + k + '"');
}
function text(s, name, required = false) {
  check(typeof s === 'string' && (!required || s.trim()), name + ' must be ' + (required ? 'nonempty ' : '') + 'text');
  check(!workingDocument(s), 'Private editorial material cannot be imported or published.');
}
// Preserve the first spelling for display. Tags use a comma as the editor delimiter.
export function normalizeTags(tags) {
  check(Array.isArray(tags), 'Tags must be a list of strings');
  const out = [], seen = new Set();
  for (const tag of tags) {
    text(tag, 'tag');
    const label = tag.normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!label) continue;
    check(!workingDocument(label) && !label.includes(','), 'Enter each tag as a separate label');
    const key = label.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(label); }
  }
  return out;
}

export function isPieceVisible(doc, p) {
  return p?.state === 'live' && (p.group == null || doc.groups.some((g) => g.id === p.group && !g.hidden));
}

export function corePieces(doc) {
  const rank = (p) => Number.isFinite(p.coreOrder) && p.coreOrder > 0 ? p.coreOrder : Infinity;
  return doc.pieces.filter((p) => isPieceVisible(doc, p)).sort((a, b) => rank(a) - rank(b));
}

const readable = (e) => !!(e.body.trim() || e.links.length || e.video || e.demo);
// Only the private editing model needs empty manuscript / attachment fields.
// Expand sparse reader records on input without changing the loaded JSON.
function editableShape(e) {
  return e?.question || e?.previewOnly ? {body:'', links:[], video:'', demo:'', ...e} : e;
}
export function editorBoard(board) {
  validateBoard(board);
  return {intro:board.intro,entries:board.entries.map(editableShape)};
}
function validateEntry(e) {
  e=editableShape(e);
  keys(e, ['id', ...investigationFields], 'investigation');
  check(validId(e.id), 'Invalid investigation id');
  text(e.title, 'title', true);
  text(e.body, 'body');
  if ('excerpt' in e) text(e.excerpt, 'preview');
  if ('textFormat' in e) check(['entry','post','essay'].includes(e.textFormat), 'Choose an inline entry, blog post or essay');
  if ('tags' in e) check(JSON.stringify(e.tags) === JSON.stringify(normalizeTags(e.tags)), 'Tags must be normalized');
  if ('question' in e) check(typeof e.question === 'boolean', 'Question must be true or false');
  if ('previewOnly' in e) check(typeof e.previewOnly === 'boolean', 'Preview only must be true or false');
  check(sections.includes(e.section), 'Choose an investigation section');
  check(Number.isFinite(e.order) && e.order > 0, 'Order must be a positive number');
  check(['live', 'draft'].includes(e.state), 'Investigation state must be draft or live');
  check(Array.isArray(e.planned) && new Set(e.planned).size === e.planned.length &&
    e.planned.every((f) => ['post', 'essay', 'video', 'short', 'demo'].includes(f)), 'Invalid planned formats');
  check(e.video === '' || videoId(e.video), 'Enter an HTTPS link to a YouTube video');
  check(e.demo === '' || validDemo(e.demo), 'Enter an HTTPS demonstration URL');
  check(Array.isArray(e.links), 'links must be a list');
  const ids = new Set();
  for (const link of e.links) {
    keys(link, ['id', 'label', 'kind'], 'investigation link');
    check(validId(link.id) && !ids.has(link.id), 'Invalid or duplicate piece link');
    text(link.label, 'link label', true);
    check(['related', 'essay', 'post'].includes(link.kind), 'Invalid piece link kind');
    ids.add(link.id);
  }
  check(!e.question || (!readable(e) && !e.excerpt && !e.body), 'A title-only question cannot also have text, links or media');
  if(e.previewOnly) {
    check(e.excerpt?.trim(), 'Write an entry preview or choose Title only.');
    check(!('question' in e) && !('textFormat' in e) && e.body==='' && !readable(e),
      'A preview-only entry cannot contain a full text, links or media');
  }
  check(e.state === 'draft' || e.question || e.previewOnly || readable(e), 'Add text, a link or media, or mark this as a title-only question');
}
export function validateBoard(board) {
  keys(board, ['intro', 'entries'], 'investigations');
  text(board.intro, 'intro');
  check(Array.isArray(board.entries), 'Investigations requires an entries list');
  const ids = new Set();
  for (const e of board.entries) {
    validateEntry(e);
    check(!ids.has(e.id), 'Duplicate investigation id "' + e.id + '"');
    ids.add(e.id);
  }
}

function visibleIds(doc) {
  return new Set(doc.pieces.filter((p) => isPieceVisible(doc, p)).map((p) => p.id));
}

export function publicInvestigations(doc) {
  const board = doc.investigations ?? { intro: '', entries: [] };
  validateBoard(board);
  const visible = visibleIds(doc);
  const markdown = (s) => s.replace(/\[([^\]]*)\]\(piece:([a-z0-9-]+)\)/g,
    (whole, words, id) => visible.has(id) ? whole : words);
  const entries = [];
  for (const e of board.entries) {
    if (e.state !== 'live') continue;
    // Build limited rows with a positive allowlist. Nothing from a private
    // manuscript, including attachment slots, belongs in either projection.
    const row = {id:e.id,title:e.title,section:e.section,order:e.order,state:'live',planned:[...e.planned]};
    if (e.tags?.length) row.tags = [...e.tags];
    if (e.question) {
      row.question = true;
      entries.push(row);
      continue;
    }
    if (e.excerpt?.trim()) row.excerpt=markdown(e.excerpt);
    if (e.previewOnly) {
      check(row.excerpt?.trim(),'A preview needs visible text or media.');
      row.previewOnly = true;
      entries.push(row);
      continue;
    }
    row.body=markdown(e.body);
    row.links=e.links.filter(l=>visible.has(l.id)).map(({id,label,kind})=>({id,label,kind}));
    row.video=e.video;
    row.demo=e.demo;
    if (e.textFormat && e.textFormat !== 'entry' && row.body.trim()) row.textFormat=e.textFormat;
    // A previously published link-only entry can become empty when its only piece is hidden.
    if (readable(row)) entries.push(row);
  }
  return { intro: markdown(board.intro), entries };
}

export function changeInvestigation(doc, op) {
  const board = doc.investigations ?? { intro: '', entries: [] };
  const { id, set } = op;
  if (op.kind === 'investigations') {
    keys(op, ['op', 'kind', 'set'], 'investigations op');
    check(op.op === 'update', 'Investigations intro only takes update');
    keys(set, ['intro'], 'investigations');
    text(set.intro, 'intro');
    doc.investigations = { intro: set.intro, entries: board.entries };
    return;
  }
  keys(op, op.op === 'delete' ? ['op', 'kind', 'id'] : ['op', 'kind', 'id', 'set'], 'investigation op');
  check(validId(id), 'Invalid investigation id');
  const old = investigation(doc, id);
  if (op.op === 'create') check(!old, 'Investigation id "' + id + '" already exists');
  else check(old, 'Unknown investigation "' + id + '"');
  if (op.op === 'delete') {
    board.entries.splice(board.entries.indexOf(old), 1);
    return;
  }
  keys(set, [...investigationFields, 'append'], 'investigation');
  const { append, ...patch } = set;
  const next = {
    ...(editableShape(old) || { id, body: '', order: 1 + Math.max(0, ...board.entries.map((e) => e.order)),
      state: 'draft', planned: [], links: [], video: '', demo: '' }),
    ...patch,
  };
  if ('append' in set) {
    check(!('body' in set), 'Use either append or body');
    text(append, 'append', true);
    next.body = next.body.trim() ? next.body.replace(/[\r\n]+$/, '') + '\n\n' + append : append;
  }
  if ('tags' in patch) next.tags = normalizeTags(patch.tags);
  // Writing an answer turns an existing question into an ordinary entry.
  if (old?.question && !('question' in patch) && readable(next)) delete next.question;
  if (next.question === false) delete next.question;
  if (next.previewOnly === false) delete next.previewOnly;
  if (typeof next.excerpt === 'string' && !next.excerpt.trim()) delete next.excerpt;
  if (next.textFormat === 'entry') delete next.textFormat;
  if (next.tags?.length === 0) delete next.tags;
  validateEntry(next);
  if (set.links) for (const l of next.links) {
    check(doc.pieces.some((p) => p.id === l.id), 'Unknown piece "' + l.id + '"');
  }
  if (next.state === 'live' && !next.question && !next.previewOnly && !next.body.trim() && !next.video && !next.demo) {
    const live = visibleIds(doc);
    check(next.links.some((l) => live.has(l.id)), 'A link-only investigation needs an available piece');
  }
  const copy = JSON.parse(JSON.stringify(next));
  if (old) board.entries[board.entries.indexOf(old)] = copy;
  else board.entries.push(copy);
  doc.investigations = board;
}

export function promotion(doc, id, options, norm, uniquePieceId) {
  keys(options, ['pieceId', 'title', 'group', 'kind', 'keep', 'tags', 'coreOrder'], 'promotion');
  const e = investigation(doc, id);
  check(e, 'Unknown investigation "' + id + '"');
  const { pieceId, kind = 'essay', keep } = options;
  check(['post', 'essay'].includes(kind), 'Choose post or essay');
  if (pieceId !== undefined) check(validId(pieceId), 'Invalid piece id');
  const explicit = doc.pieces.find((p) => p.id === pieceId);
  const title = options.title ?? explicit?.title ?? e.title;
  text(title, 'title', true);
  const matches = doc.pieces.filter((p) => norm(p.title) === norm(title));
  check(matches.length <= 1, 'More than one piece matches the title');
  check(!explicit || !matches.length || matches[0] === explicit, 'Piece id and title name different pieces');
  const seed = explicit || matches[0];
  check(!seed || (seed.state === 'seed' && !seed.locked && !seed.bodyText.trim()),
    'Only an empty, unlocked seed can be reused. Link the existing piece or choose a different title.');
  const target = seed?.id || pieceId || uniquePieceId(doc, title);
  const pieceSet = { title, state: 'draft', group: options.group ?? seed?.group ?? null, body: e.body };
  if ('tags' in options) pieceSet.tags = normalizeTags(options.tags);
  else if (e.tags?.length) pieceSet.tags = normalizeTags([...(seed?.tags || []), ...e.tags]);
  if ('coreOrder' in options) pieceSet.coreOrder = options.coreOrder;
  if (!seed?.type) pieceSet.type = kind === 'essay' ? 'Essay' : 'Blog post';
  const entrySet = { links: [...e.links.filter((l) => l.id !== target), { id: target, label: title, kind }] };
  if (keep !== undefined) {
    check(Number.isInteger(keep) && keep >= 0, 'keep must be a nonnegative paragraph count');
    const source = e.body.trim();
    if (keep === 0) entrySet.body = '';
    else {
      const split = [...source.matchAll(/\r?\n(?:[ \t]*\r?\n)+/g)][keep - 1];
      check(split, 'Leave at least one paragraph for the independent piece');
      entrySet.body = source.slice(0, split.index);
      pieceSet.body = source.slice(split.index + split[0].length);
    }
  }
  check(pieceSet.body.trim(), 'The independent piece needs text');
  return [
    { op: seed ? 'update' : 'create', kind: 'piece', id: target, set: pieceSet },
    { op: 'update', kind: 'investigation', id, set: entrySet },
  ];
}
