// Blawg operator: Waleed types a change, a model carries it out as changeset ops, he sees the diff and saves.
// The model never touches files. Everything it does goes through model.js applyOps, the same rules as the editor.
// No DOM in this file: the editor page and the reader's edit mode both use it, and so do the node tests.
import * as M from './model.js';
import { workingDocument } from './investigation-model.js';

export const ANTHROPIC = 'https://api.anthropic.com/v1/messages';
export const OPENAI = 'https://api.openai.com/v1/responses';
export const PROVIDERS = { anthropic: { name: 'Anthropic', host: 'api.anthropic.com', hint: 'sk-ant-…' }, openai: { name: 'OpenAI', host: 'api.openai.com', hint: 'sk-…' } };
export const MODELS = [
  { id: 'claude-opus-5-5', provider: 'anthropic', name: 'Claude Opus 5.5', note: 'most careful, about 10 to 15 cents a command' },
  { id: 'claude-haiku-5-5', provider: 'anthropic', name: 'Claude Haiku 5.5', note: 'fast, under a cent a command' },
  { id: 'gpt-6.2-sol', provider: 'openai', name: 'GPT-6.2 Sol', note: 'the model Warb uses by default' },
  { id: 'gpt-6-luna', provider: 'openai', name: 'GPT-6 Luna', note: 'the lighter, cheaper one' },
];
export const DEFAULT_MODEL = MODELS[0].id;
// Which provider a model id belongs to. A model id typed by hand is OpenAI's unless it starts with "claude".
export function providerOf(model) { const m = MODELS.find((x) => x.id === model); return m ? m.provider : /^claude/i.test(String(model)) ? 'anthropic' : 'openai'; }
export const MAX_TURNS = 14;

// ---------- the brief: what the operator is for ----------
export const BRIEF = `You are the operator of Waleed Raza's blog (he calls it the blawg) at waleedaraza.github.io/blawg. Waleed types a change he wants; you carry it out with your tools; he then sees a diff and decides whether to save it.

What you are for
You are his hands, not his editor. He writes everything on this blog himself and it matters to him that every sentence is his. Your job is the mechanical work he would otherwise do by clicking through an editor: moving text, cutting, pasting what he dictates, fixing a link, placing a picture, changing a title, moving a piece to another section, showing or hiding a piece, connecting two pieces. Do exactly what was asked and nothing beside it.

The rules that follow from that
- Never write prose for him. Text you put on the site must be copied from his command or already be on the site. If he dictates a sentence, use his words verbatim, including his punctuation and capitalisation. Do not tidy, rephrase, shorten, or "improve" anything he did not ask you to change.
- The exception is when he asks for a mechanical correction ("fix the typos in X", "capitalise the title"). Then do that and only that.
- Do not give opinions, suggestions, or praise. Do not propose follow-up edits.
- Only real links. A link to another piece is [his words](piece:<id>) and the id must exist. Use an outside URL only if he gave it in the command or it is already on the site. Never invent a connection between pieces; create one only when he asks.
- Delete only when he plainly says to delete or remove. Hiding a piece is state "draft", not a delete.
- If the command can be read two ways and a wrong guess would change his words or remove something, change nothing and ask one short question instead. If it is merely terse, take the most literal reading and do it.
- Leave everything he did not mention exactly as it is.

How the blog is stored
- Sections (called groups in the data): id, name, order, hidden, and an intro in Markdown.
- Pieces: id, title, desc (the introduction on the full piece), corePreview (optional Markdown for Core Collections, empty for the opening paragraphs or null to inherit desc), optional group, type (one of: ${M.TYPES.join(', ')}), state ("live" = shown unless its group is hidden, "draft" = hidden), img (a preview picture path or null), art (TV art ids), and a Markdown body.
- Core Collections lists available pieces in ascending coreOrder, followed by pieces without an order in their original sequence. To arrange pieces set positive numeric coreOrder values. Use null to clear one. A group is optional. Leave existing groups unchanged unless specifically instructed.
- Both pieces and investigations take tags, an array of labels. Preserve unrelated tags and the author's spelling. Send the full array on each change and [] to clear it. Never include private notes, source references or inventory in any field.
- Connections between pieces: id (lk-NNN), ends (two or more piece ids), text, label, state.
- The blog's own introduction is @site. The TV introduction at @tv applies to the whole gallery. Each artwork also has its own independent caption at @art:<artId>. The introduction to browsing Core Collections and Entries is @browse. These are separate Markdown passages. Never use an art assignment to change a caption.
- Entries (investigations in the data) has its own Markdown intro and independently ordered entries. The seven section names are ${M.sections.join(' / ')}. Use the exact name. These sections are separate from piece groups. An entry and a piece may have the same name.
- In Markdown: a link to a piece is [words](piece:<id>); ==words== is a highlight; a picture is ![words](img/<name>.jpg) and must be a file that exists or one attached to this command.
- Locked pieces hold ciphertext. You cannot read or edit their bodies.

Your tools
- read: get a piece, an intro, an artwork caption or an entry. Read a text before editing it. Use @i:<id> for an entry and @investigations for its own intro. The metadata line above an entry is separate from the Markdown.
- search: find where words appear when he refers to a passage without naming the piece.
- edit_text: replace one exact passage in a body or intro. Use the smallest passage that pins the spot so the words around it cannot drift. To move a passage, remove it in one call and insert it in another.
- change: structural changes as ops, including titles, descriptions, sections, types, visibility, pictures, pieces, connections, TV art, investigations and their append and promote actions.
Tool errors tell you what was wrong. Fix the call and try again.

Op format for the change tool
{"op":"update","kind":"piece","id":"<id>","set":{"title":"...","desc":"...","group":"<groupId>","type":"Note","state":"live","img":"blawg/img/<name>.jpg"}}
{"op":"create","kind":"piece","id":"<new-lowercase-slug>","set":{"title":"...","desc":"...","type":"Note","state":"draft","body":"..."}}
{"op":"update","kind":"piece","id":"<id>","set":{"tags":["<tag>"],"coreOrder":2}}
{"op":"delete","kind":"piece","id":"<id>"}
{"op":"create","kind":"connection","id":"<next lk-NNN>","set":{"ends":["<id>","<id>"],"text":"","label":"","state":"live"}}
{"op":"update","kind":"connection","id":"lk-001","set":{"state":"draft"}}   {"op":"delete","kind":"connection","id":"lk-001"}
{"op":"update","kind":"group","id":"<groupId>","set":{"name":"...","order":2,"hidden":true}}   (create and delete work the same way; a section must be empty to delete)
{"op":"assign","kind":"art","target":"piece|type|group|gallery","key":"<pieceId|type|groupId>","art":["<artId>"]}
{"op":"update","kind":"site","set":{"tvIntro":"...","browseIntro":"..."}}
{"op":"update","kind":"site","set":{"tagColors":{"dark":"#d38b5e","paper":"#934817"},"formatColors":{"dark":"#63c6b2","paper":"#176d61"}}}
For topic tags or format labels, set only the requested pair of #RRGGBB colors. Keep the other theme's current value when changing one theme. Use null to restore the defaults for a pair.
{"op":"update","kind":"art","id":"<artId>","set":{"caption":"..."}}
Use change to fill an empty passage or caption, or edit_text for an existing one. Only send the fields he asks for. Use an empty string to clear the passage.
New pieces are created hidden (state "draft") unless he says to show them. Ids are lowercase words joined by hyphens and never change once made.

Entries in the change tool
{"op":"create","kind":"investigation","id":"<slug>","set":{"title":"...","section":"Case Studies","body":"...","state":"draft"}}
{"op":"update","kind":"investigation","id":"<id>","set":{"section":"Ideas & Arguments","order":2,"planned":["essay","video"],"append":"...","links":[{"id":"<pieceId>","label":"<piece title>","kind":"related"}]}}
{"op":"create","kind":"investigation","id":"<slug>","set":{"title":"...","section":"Answers & Guides","question":true,"planned":["short"],"tags":["<tag>"]}}
{"op":"promote","kind":"investigation","id":"<id>","set":{"kind":"essay","keep":2}}
{"op":"update","kind":"investigations","set":{"intro":"..."}}
- Use bare entry ids in ops. For bulk changes send several ops together. Update only the requested fields. Use append for new paragraphs and edit_text for passages. Use body or intro to fill empty text. Delete and state work as for pieces. New investigations start as drafts. Never import editorial notes or inventories.
- Set question to true only for a deliberately title-only investigation with no body, links or attached media. Adding an answer clears the flag. Never attach writing or media to a public title-only row without explicit approval to release it. For private edits under a public title, use Writing. Never treat an empty draft as a public question without the author's instruction.
- excerpt is the optional Markdown shown when readers expand the title. Leave it empty to show the entry inline. Read always opens the full body.
- textFormat sets the text available to read now (entry, post or essay). Use entry for an ordinary inline note. Video essays and demos require actual links.
- planned lists future formats (post, essay, video for a video essay, short for a reel or short, demo). An entry can stand alone with an empty list. A plan creates no media. Set video to the actual YouTube URL or demo to the actual demonstration URL only when supplied. Use links for existing pieces, kind related for references and essay or post for actual treatments. Arrays replace earlier values, so read first and retain other links and plans. Never turn a related piece into a treatment by inference.
- To make an independent essay or post, read the entry and check the piece list for existing seeds, drafts and published work first. Use promote with kind essay or post. Pass pieceId to reuse a matching empty seed and title for a requested new title. Promotion inherits tags from the entry and seed. Optionally pass coreOrder or tags. Omit keep to copy the full entry. Only set keep to split it explicitly, retaining that many leading paragraphs here and moving the rest into the linked draft. Drafts stay private. Publish only approved reader content, and only when the author requests it.

When you are done
Reply with one or two plain sentences saying what you changed, naming the pieces. If you changed nothing, say why or ask your question. He reads the diff himself, so do not recite it.`;

// ---------- what the model is shown of the site ----------
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const siteTargets = new Map([
  ['@site', ['intro', 'blog introduction']],
  ['@tv', ['tvIntro', 'TV introduction']],
  ['@browse', ['browseIntro', 'browsing introduction']],
]);
export function siteIndex(doc) {
  const groups = [...doc.groups].sort((a, b) => a.order - b.order);
  const lines = ['SECTIONS (id | name | intro length)'];
  for (const g of groups) lines.push(`${g.id} | ${one(g.name)}${g.hidden ? ' | hidden section' : ''} | intro ${(g.intro || '').length} chars`);
  for (const [target, [field, name]] of siteTargets) lines.push(`${target} | ${name} | ${M.siteText(doc.site, field).length} chars`);
  lines.push('Reader colors | ' + JSON.stringify({ tagColors: doc.site.tagColors ?? M.READER_COLORS.tagColors, formatColors: doc.site.formatColors ?? M.READER_COLORS.formatColors }));
  lines.push('', 'PIECES in Core order then hidden pieces (id | title | optional group | type | state | body length | description | coreOrder | tags)');
  const ps = [...M.corePieces(doc), ...doc.pieces.filter((p) => !M.isPieceVisible(doc, p))];
  for (const p of ps) {
    const state = p.state === 'live' && !M.isPieceVisible(doc, p) ? 'live but hidden' : p.state;
    lines.push(`${p.id} | ${one(p.title)} | ${p.group ?? '-'} | ${p.type ?? '-'} | ${state} | ${p.locked ? 'locked' : (p.bodyText || '').length + ' chars'}${p.img ? ' | img ' + p.img : ''} | ${one(p.desc)} | ${p.coreOrder ?? '-'} | ${p.tags?.join(', ') || '-'}`);
  }
  lines.push('', `INVESTIGATIONS (@investigations intro: ${doc.investigations.intro.length} chars)`, 'target | title | order | state | planned | attached works | tags');
  for (const section of M.sections) {
    const entries = doc.investigations.entries.filter((e) => e.section === section).sort((a, b) => a.order - b.order);
    if (!entries.length) continue;
    lines.push(section);
    for (const e of entries) {
      const works = [...e.links.map((l) => l.kind + ':' + l.id), e.video && 'video', e.demo && 'demo'].filter(Boolean);
      lines.push(`@i:${e.id} | ${one(e.title)} | ${e.order} | ${e.state}${e.question ? ' question' : ''} | ${e.planned.join(',') || '-'} | ${works.join(',') || '-'} | ${e.tags?.join(', ') || '-'}`);
    }
  }
  lines.push('', 'CONNECTIONS (id | ends | state | text)');
  for (const c of doc.connections) lines.push(`${c.id} | ${c.ends.join(' , ')} | ${c.state} | ${one(c.text)}`);
  lines.push('', 'TV ART (caption target | name | caption length)');
  for (const a of doc.art.library) lines.push(`@art:${a.id} | ${one(a.name)} | ${(a.caption || '').length} chars`);
  return lines.join('\n');
}

export const TOOLS = [
  { name: 'read', description: 'Get a piece by id, "@site" (blog intro), "@tv" (TV intro), "@browse" (browsing intro), "@art:<artId>" (artwork caption), "@g:<sectionId>" (section intro), "@investigations" (Entries intro) or "@i:<entryId>" (entry metadata and Markdown).',
    input_schema: { type: 'object', properties: { targets: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 12 } }, required: ['targets'], additionalProperties: false } },
  { name: 'search', description: 'Find words in titles, descriptions, intros, artwork captions and bodies, ignoring case. Optionally limit the search to Entries or blog pieces. Returns up to 20 targets and excerpts at a time.',
    input_schema: { type: 'object', properties: { query: { type: 'string' }, scope: { type: 'string', enum: ['investigations', 'pieces'] }, offset: { type: 'integer', minimum: 0 } }, required: ['query'], additionalProperties: false } },
  { name: 'edit_text', description: 'Replace one exact passage in a text using the same target as read. For investigation entries this edits the Markdown body only. find must appear exactly once. Include enough surrounding text to make it unique. replace is the new text (an empty string removes the passage).',
    input_schema: { type: 'object', properties: { target: { type: 'string' }, find: { type: 'string' }, replace: { type: 'string' } }, required: ['target', 'find', 'replace'], additionalProperties: false } },
  { name: 'change', description: 'Apply structural ops (see the op format in your instructions). All ops in one call apply together or not at all.',
    input_schema: { type: 'object', properties: { ops: { type: 'array', items: { type: 'object' }, minItems: 1 } }, required: ['ops'], additionalProperties: false } },
];

// ---------- a session: the working copy the tools act on ----------
// doc: the editor's current document (with unsaved changes). files: {repoPath: base64} pictures available to this command.
export function createSession(doc, files = {}) {
  return { start: doc, doc: M.clone(doc), files: { ...files }, ops: [], messages: [], provider: null, log: [], usage: { in: 0, out: 0 } };
}
function keepKnown(from, to) { to._knownFiles = from._knownFiles || []; return to; }

function textOf(doc, target) {
  if (siteTargets.has(target)) {
    const [field, name] = siteTargets.get(target);
    return { text: M.siteText(doc.site, field), op: (v) => ({ op: 'update', kind: 'site', set: { [field]: v } }), name: 'the ' + name };
  }
  if (typeof target === 'string' && target.startsWith('@art:')) {
    const a = M.artItem(doc, target.slice(5));
    if (!a) return { error: `no artwork with id "${target.slice(5)}"` };
    return { text: a.caption || '', op: (v) => ({ op: 'update', kind: 'art', id: a.id, set: { caption: v } }), name: `caption for "${a.name}"` };
  }
  if (target === '@investigations') return { text: doc.investigations.intro, op: (v) => ({ op: 'update', kind: 'investigations', set: { intro: v } }), name: 'the Entries intro' };
  if (typeof target === 'string' && target.startsWith('@i:')) {
    const e = M.investigation(doc, target.slice(3));
    if (!e) return { error: `no investigation with id "${target.slice(3)}"` };
    const { id, title, section, order, state, planned, links, video, demo } = e;
    const meta = JSON.stringify({ id, title, section, order, state, planned, links, video, demo, excerpt: e.excerpt, textFormat: e.textFormat || 'entry', question: e.question, tags: e.tags });
    return { text: e.body, meta, op: (v) => ({ op: 'update', kind: 'investigation', id, set: { body: v } }), name: `investigation "${title}"` };
  }
  if (typeof target === 'string' && target.startsWith('@g:')) {
    const g = M.group(doc, target.slice(3));
    if (!g) return { error: `no section "${target.slice(3)}"` };
    return { text: g.intro || '', op: (v) => ({ op: 'update', kind: 'group', id: g.id, set: { intro: v } }), name: `the intro of section "${g.name}"` };
  }
  const p = M.piece(doc, target);
  if (!p) return { error: `no piece with id "${target}"` };
  if (p.locked) return { error: `piece "${target}" is locked; its text cannot be read or edited here` };
  return { text: p.bodyText || '', op: (v) => ({ op: 'update', kind: 'piece', id: p.id, set: { body: v } }), name: `"${p.title}"` };
}

function applyToSession(s, ops) {
  const trial = M.applyOps(keepKnown(s.start, s.doc), ops, s.files);
  if (trial.errorCount) return { errors: trial.results.flatMap((r, i) => r.errors.map((e) => `op ${i + 1}: ${e}`)) };
  const missing = [];
  // Store the ordinary edits behind a promotion so a later replay never re-splits changed prose.
  for (const op of trial.ops) for (const field of ['body', 'intro', 'append', 'excerpt', 'tvIntro', 'browseIntro', 'caption']) {
    for (const p of M.textImages(op.set?.[field])) if (!s.files[p] && !(s.start._knownFiles || []).includes(p)) missing.push(p.slice(6));
  }
  if (missing.length) return { errors: [...new Set(missing)].map((m) => `picture "${m}" is not in the repo and was not attached to this command`) };
  s.doc = trial.doc; s.ops.push(...M.clone(trial.ops));
  return { warnings: [...new Set(trial.results.flatMap((r) => r.warnings || []))], cascaded: trial.results.flatMap((r) => r.cascaded || []) };
}

// Run one tool call against the session. Returns {text, isError, step}: text goes back to the model, step is the line Waleed sees.
export function runTool(s, name, input) {
  const bad = (text) => ({ text, isError: true, step: null });
  input = input && typeof input === 'object' ? input : {};
  if (name === 'read') {
    const targets = Array.isArray(input.targets) ? input.targets : [];
    if (!targets.length) return bad('read needs a list of targets');
    const parts = [], names = [];
    for (const t of targets) {
      const r = textOf(s.doc, t);
      if (r.error) parts.push(`### ${t}\nERROR: ${r.error}`);
      else { parts.push(`### ${t}\n${r.meta ? r.meta + '\n' : ''}${r.text || '(empty)'}`); names.push(r.name); }
    }
    return { text: parts.join('\n\n'), isError: false, step: names.length ? `read ${names.join(', ')}` : null };
  }
  if (name === 'search') {
    const q = one(input.query).toLowerCase();
    if (!q) return bad('search needs a query');
    const hits = [];
    const look = (id, label, text) => {
      const low = String(text || '').toLowerCase(); let i = low.indexOf(q), n = 0; const ex = [];
      while (i >= 0 && n < 3) { ex.push('…' + one(String(text).slice(Math.max(0, i - 70), i + q.length + 70)) + '…'); n++; i = low.indexOf(q, i + q.length); }
      if (ex.length) hits.push(`${id} (${label}):\n  ${ex.join('\n  ')}`);
    };
    if (input.scope !== 'investigations') {
      for (const [target, [field, name]] of siteTargets) look(target, name, M.siteText(s.doc.site, field));
      for (const a of s.doc.art.library) look('@art:' + a.id, a.name, [a.name, a.caption].join('\n'));
      for (const g of s.doc.groups) look(`@g:${g.id}`, `intro of section ${g.name}`, g.intro);
      for (const p of s.doc.pieces) look(p.id, p.title, [p.title, p.desc, p.corePreview, ...(p.tags || []), p.locked ? '' : p.bodyText].join('\n'));
    }
    if (input.scope !== 'pieces') {
      look('@investigations', 'Entries intro', s.doc.investigations.intro);
      for (const e of s.doc.investigations.entries) look(`@i:${e.id}`, e.title, [e.title, e.body, ...(e.tags || []), ...e.links.map((l) => l.id + ' ' + l.label)].join('\n'));
    }
    const offset = Number.isSafeInteger(input.offset) && input.offset > 0 ? input.offset : 0;
    const page = hits.slice(offset, offset + 20);
    if (hits.length > offset + 20) page.push(`More matches available. Search again with offset ${offset + 20}.`);
    return { text: page.join('\n') || 'no matches', isError: false, step: `searched for "${one(input.query)}"` };
  }
  if (name === 'edit_text') {
    const r = textOf(s.doc, input.target);
    if (r.error) return bad(r.error);
    if (typeof input.find !== 'string' || !input.find) return bad('find must be a non-empty string');
    if (typeof input.replace !== 'string') return bad('replace must be a string');
    const n = r.text.split(input.find).length - 1;
    if (n === 0) return bad(`that passage is not in ${r.name}. Read it again and copy the passage exactly, character for character.`);
    if (n > 1) return bad(`that passage appears ${n} times in ${r.name}. Include more of the surrounding text so it is unique.`);
    const out = applyToSession(s, [r.op(r.text.replace(input.find, () => input.replace))]);
    if (out.errors) return bad(out.errors.join('; '));
    return { text: 'done' + (out.warnings.length ? '. Warning: ' + out.warnings.join('; ') : ''), isError: false, step: `edited ${r.name}` };
  }
  if (name === 'change') {
    const ops = Array.isArray(input.ops) ? input.ops : [];
    if (!ops.length) return bad('change needs a list of ops');
    const out = applyToSession(s, ops);
    if (out.errors) return bad('Nothing was applied. ' + out.errors.join('; '));
    const what = ops.map((o) => `${o.op} ${o.kind}${o.id || o.key ? ' ' + (o.id || o.key) : ''}`).join(', ');
    return { text: 'done' + (out.cascaded.length ? '. Also: ' + out.cascaded.map((c) => `${c.kind} ${c.id} ${c.what}`).join(', ') : '') + (out.warnings.length ? '. Warning: ' + out.warnings.join('; ') : ''), isError: false, step: what };
  }
  return bad(`unknown tool "${name}"`);
}

// ---------- talking to the model ----------
export class OperatorError extends Error {}

async function post(url, headers, body, who, fetchFn) {
  let r;
  try { r = await fetchFn(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }); }
  catch (e) { throw new OperatorError(`Could not reach ${who.name} from this browser (offline, or this network blocks ${who.host}).`); }
  let data = null;
  try { data = await r.json(); } catch (e) { /* not json */ }
  if (!r.ok) {
    const msg = (data && data.error && data.error.message) || r.statusText || '';
    if (r.status === 401) throw new OperatorError(`${who.name} refused the API key. Check it in settings.`);
    if (r.status === 404) throw new OperatorError(`${who.name} does not know the model "${body.model}". Pick another in settings. ${msg}`);
    if (r.status === 429) throw new OperatorError(`${who.name} says slow down or the key is out of credit (429). ${msg}`);
    if (r.status === 529 || r.status >= 500) throw new OperatorError(`${who.name} is having trouble right now (${r.status}). Try again in a minute.`);
    throw new OperatorError(`${who.name} ${r.status}: ${msg}`);
  }
  return data || {};
}

// Each provider keeps the conversation in its own shape (s.messages). One step returns
// {reply, calls:[{id,name,input}], stop:'tool'|'end'|'refusal'|'max'}; results() adds the tool results for the next step.
// Requests go straight from the browser: the key is sent to that provider's API and nowhere else.
const ADAPTERS = {
  anthropic: {
    user(s, text) { s.messages.push({ role: 'user', content: text }); },
    async step(s, { key, model, fetchFn }) {
      const body = { model, max_tokens: 16000, system: [{ type: 'text', text: BRIEF }], tools: TOOLS, messages: s.messages, cache_control: { type: 'ephemeral' }, output_config: { effort: 'medium' } };
      const res = await post(ANTHROPIC, { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body, PROVIDERS.anthropic, fetchFn);
      if (res.usage) { s.usage.in += (res.usage.input_tokens || 0) + (res.usage.cache_read_input_tokens || 0) + (res.usage.cache_creation_input_tokens || 0); s.usage.out += res.usage.output_tokens || 0; }
      const content = Array.isArray(res.content) ? res.content : [];
      if (res.stop_reason === 'refusal') return { reply: '', calls: [], stop: 'refusal' };
      s.messages.push({ role: 'assistant', content });   // whole content, thinking blocks included, goes back unchanged
      const calls = content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input }));
      return { reply: content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(), calls,
        stop: res.stop_reason === 'tool_use' && calls.length ? 'tool' : res.stop_reason === 'max_tokens' ? 'max' : 'end' };
    },
    results(s, outs) { s.messages.push({ role: 'user', content: outs.map((o) => ({ type: 'tool_result', tool_use_id: o.id, content: o.text, ...(o.isError ? { is_error: true } : {}) })) }); },
    undoUser(s) { s.messages.pop(); },
  },
  // OpenAI's Responses API, the way Warb calls it: nothing stored there, reasoning passed back encrypted with the tool results.
  openai: {
    user(s, text) { s.messages.push({ role: 'user', content: text }); },
    async step(s, { key, model, fetchFn }) {
      const body = { model, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: 'medium' }, instructions: BRIEF, input: s.messages, max_output_tokens: 16000,
        tools: TOOLS.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema, strict: false })) };
      const res = await post(OPENAI, { authorization: `Bearer ${key}` }, body, PROVIDERS.openai, fetchFn);
      if (res.usage) { s.usage.in += res.usage.input_tokens || 0; s.usage.out += res.usage.output_tokens || 0; }
      const out = Array.isArray(res.output) ? res.output : [];
      const parts = out.filter((x) => x.type === 'message').flatMap((x) => (Array.isArray(x.content) ? x.content : []));
      if (!out.some((x) => x.type === 'function_call') && parts.length && parts.every((c) => c.type === 'refusal')) return { reply: '', calls: [], stop: 'refusal' };
      s.messages.push(...out);   // every output item, reasoning included, goes back unchanged
      const calls = out.filter((x) => x.type === 'function_call').map((x) => { let input = {}; try { input = JSON.parse(x.arguments || '{}'); } catch (e) { input = { _bad: true }; } return { id: x.call_id, name: x.name, input }; });
      const cut = res.status === 'incomplete' && res.incomplete_details && res.incomplete_details.reason === 'max_output_tokens';
      return { reply: parts.filter((c) => c.type === 'output_text').map((c) => c.text).join('\n').trim(), calls, stop: calls.length ? 'tool' : cut ? 'max' : 'end' };
    },
    results(s, outs) { for (const o of outs) s.messages.push({ type: 'function_call_output', call_id: o.id, output: o.isError ? 'ERROR: ' + o.text : o.text }); },
    undoUser(s) { s.messages.pop(); },
  },
};

// Carry out one command (or a follow-up in the same session). onStep(line) is called as tools run.
// keys: {anthropic, openai}. The model decides the provider; a session stays with the provider it started on.
// Resolves {reply, changed}. The session keeps the ops and the working document.
export async function runCommand(s, command, { keys = {}, model = DEFAULT_MODEL, attached = [], onStep = () => {}, fetchFn = fetch } = {}) {
  if (workingDocument(command)) throw new OperatorError('The private working document cannot be sent to the Operator. Paste only the entry text you want to use.');
  const provider = providerOf(model), who = PROVIDERS[provider], A = ADAPTERS[provider], key = keys[provider];
  if (!key) throw new OperatorError(`No ${who.name} API key yet. Add one in settings.`);
  if (s.provider && s.provider !== provider) throw new OperatorError('The model was changed in the middle of this change. Start over, or switch the model back.');
  s.provider = provider;
  const before = s.ops.length;
  const first = !s.messages.length;
  const note = attached.length ? `\n\nPictures attached to this command (already sized for the site): ${attached.map((p) => p.replace(/^blawg\//, '')).join(', ')}. In a text, a picture is ![](img/<name>); as a piece's preview picture it is "img":"blawg/img/<name>".` : '';
  A.user(s, first
    ? `The site as it is now:\n\n${siteIndex(s.doc)}\n\n---\nWaleed's command:\n${command}${note}`
    : `Waleed's follow-up on the same change (your earlier edits are still in place unless he says to undo them):\n${command}${note}`);
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const r = await A.step(s, { key, model, fetchFn });
    if (r.stop === 'refusal') { A.undoUser(s); throw new OperatorError('The model declined this command.'); }
    if (r.stop === 'tool') {
      A.results(s, r.calls.map((c) => {
        const out = c.input && c.input._bad ? { text: 'the arguments were not valid JSON', isError: true, step: null } : runTool(s, c.name, c.input);
        if (out.step) { s.log.push(out.step); onStep(out.step); }
        return { id: c.id, text: out.text, isError: out.isError };
      }));
      continue;
    }
    if (r.stop === 'max') throw new OperatorError('The model ran out of room mid-answer. Ask for a smaller change.');
    return { reply: r.reply, changed: s.ops.length > before };
  }
  throw new OperatorError('The operator took too many steps without finishing. What it did so far is shown below.');
}

// ---------- the word check: what in the result did not come from him ----------
// Words are compared without case or punctuation. Link targets and picture paths are not words.
const stripTargets = (t) => String(t ?? '').replace(/\]\((?:piece:|img\/|https?:\/\/|mailto:)[^)\s]*\)/g, '] ');
const wordKey = (w) => w.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
export function words(t) { return String(t ?? '').split(/\s+/).map((x) => wordKey(stripTargets(x))).filter(Boolean); }

// Everything Waleed has written: the command(s) plus every text on the site before the change.
export function corpus(doc, commands = []) {
  const texts = [...commands, ...[...siteTargets.values()].map(([field]) => M.siteText(doc.site, field)),
    ...doc.art.library.flatMap((a) => [a.name, a.caption]), ...doc.groups.flatMap((g) => [g.name, g.intro]),
    doc.investigations.intro, ...doc.investigations.entries.flatMap((e) => [e.title, e.body, ...e.links.map((l) => l.label)]),
    ...doc.pieces.flatMap((p) => [p.title, p.desc, p.corePreview || '', p.locked ? '' : p.bodyText]), ...doc.connections.flatMap((c) => [c.text, c.label])];
  return texts.map((t) => ' ' + words(t).join(' ') + ' ').join('\n');
}

// Word-level diff of two texts. Returns [{t:'=' | '+' | '-', s}] where s keeps the original spacing.
export function wordDiff(a, b) {
  const tok = (t) => String(t ?? '').match(/\s*\S+|\s+$/g) || [];
  const A = tok(a), B = tok(b), ka = A.map((x) => x.trim()), kb = B.map((x) => x.trim());
  let pre = 0; while (pre < A.length && pre < B.length && ka[pre] === kb[pre]) pre++;
  let suf = 0; while (suf < A.length - pre && suf < B.length - pre && ka[A.length - 1 - suf] === kb[B.length - 1 - suf]) suf++;
  const out = [], push = (t, s) => { if (!s) return; const last = out[out.length - 1]; if (last && last.t === t) last.s += s; else out.push({ t, s }); };
  push('=', A.slice(0, pre).join(''));
  const x = ka.slice(pre, A.length - suf), y = kb.slice(pre, B.length - suf), X = A.slice(pre, A.length - suf), Y = B.slice(pre, B.length - suf);
  const n = x.length, m = y.length;
  if (n * m > 6e6) { push('-', X.join('')); push('+', Y.join('')); }
  else {
    const W = m + 1, L = new Int32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = x[i] === y[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (x[i] === y[j]) { push('=', Y[j]); i++; j++; }
      else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) push('-', X[i++]);
      else push('+', Y[j++]);
    }
    while (i < n) push('-', X[i++]);
    while (j < m) push('+', Y[j++]);
  }
  push('=', B.slice(B.length - suf).join(''));
  return out;
}

// The text fields of a diff entry that hold his words.
const WORD_FIELDS = { piece: ['title', 'desc', 'corePreview', 'body'], group: ['name', 'intro'], connection: ['text', 'label'], site: ['intro', 'tvIntro', 'browseIntro'], art: ['caption'], investigation: ['title', 'body'], investigations: ['intro'] };

function wordFields(e) {
  const fields = e.fields.filter((f) => (WORD_FIELDS[e.kind] || []).includes(f.f) && typeof f.new === 'string');
  if (e.kind === 'investigation') {
    const links = e.fields.find((f) => f.f === 'links');
    for (const [i, link] of (links?.new || []).entries()) {
      const old = links.old?.find((x) => x.id === link.id)?.label || '';
      if (link.label && link.label !== old) fields.push({ f: `link ${i + 1} label`, old, new: link.label });
    }
  }
  return fields;
}

// For the diff between two documents: each changed text with its word diff, and the added words that are not his.
// An added word is his when it sits in a run of three words of the new text (fewer when the text is shorter) that also
// appears, in that order, in a command or somewhere on the site before the change. So moved passages and dictated
// lines pass, wherever they are joined, and a reworded or invented phrase does not.
const TOKEN_RE = /\s*\S+|\s+$/g;
export function review(before, after, commands = []) {
  const body = corpus(before, commands);
  const out = [];
  for (const e of M.diff(before, after)) {
    for (const f of wordFields(e)) {
      // every token of the new text, in order: {s, key, added}
      const toks = [];
      const diff = wordDiff(typeof f.old === 'string' ? f.old : '', f.new);
      for (const g of diff) if (g.t !== '-') for (const s of g.s.match(TOKEN_RE) || []) toks.push({ s, key: wordKey(stripTargets(s)), added: g.t === '+', g });
      const w = toks.filter((t) => t.key), n = w.length, m = Math.min(3, n);
      const hit = new Uint8Array(n);   // hit[k]: word k is inside a window that is his
      for (let i = 0; i + m <= n; i++) if (body.includes(' ' + w.slice(i, i + m).map((t) => t.key).join(' ') + ' ')) for (let k = i; k < i + m; k++) hit[k] = 1;
      w.forEach((t, k) => { t.foreign = t.added && !hit[k]; });
      // rebuild the segments, splitting added runs where his words end and other words begin
      const segs = [], push = (t, s, foreign) => { const last = segs[segs.length - 1]; if (last && last.t === t && !!last.foreign === !!foreign) last.s += s; else segs.push(t === '+' ? { t, s, foreign: !!foreign } : { t, s }); };
      let ti = 0, prev = false;
      for (const g of diff) {
        if (g.t === '-') { push('-', g.s); continue; }
        for (; ti < toks.length && toks[ti].g === g; ti++) { const t = toks[ti]; if (t.key) prev = !!t.foreign; push(g.t, t.s, g.t === '+' && (t.key ? t.foreign : prev && t.added)); }
      }
      out.push({ kind: e.kind, id: e.id, label: e.label, field: f.f, sign: e.sign, segs, foreign: segs.filter((g) => g.foreign).map((g) => g.s.trim()) });
    }
  }
  return out;
}
