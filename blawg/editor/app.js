// Writing saves privately. Both publication paths project reader-visible content only.
import { publicDoc } from './private-publish.js';
import { openWriting, saveWriting, privateBackup, publication, assertCurrentWriting } from './hosted.js';
import { clearPrivate } from './private-store.js';
import * as C from './crypto.js';
import * as M from './model.js';
import { renderMarkdown } from './markdown.js';
import { markdownTools } from './markdown-tools.js';
import { GitHub, loadSnapshot, changedPaths, commitFiles } from './github.js';
import { staticFiles, staticChanges } from './static.js';
import { prepareImage, imageName } from './images.js';
import * as O from './operator.js';
import { investigationsEditor } from './investigations.js';
import { reviewCommands } from './review-operator.js';
import { positioningOps } from './inventory-model.js';
import { inventoryEditor, reviewRequest } from './inventory.js';
import { restoreDevice, deviceCopy } from './investigation-drafts.js';

const local = (location.protocol === 'file:' && window.BLAWG_OFFLINE) ||
  (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && new URLSearchParams(location.search).has('local'));
const deviceKey = 'blawg.editor.investigation-drafts';
const localKey = 'blawg.investigations.preview';
async function readDevice() {
  const env = JSON.parse(localStorage.getItem(deviceKey) || 'null');
  return env ? C.decryptJSON(S.key, env.iv, env.ct) : null;
}
async function writeDevice(next) {
  if (next && (next.ops?.length || next.rows?.length || next.intro)) {
    const env = await C.encryptJSON(S.key, next);
    localStorage.setItem(deviceKey, JSON.stringify(env));
  } else localStorage.removeItem(deviceKey);
  S.device = next;
}
function previewImages() {
  return Object.fromEntries(Object.entries({ ...S.device?.files, ...S.files }).map(([p, bytes]) =>
    [p, 'data:image/' + (p.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + bytes]));
}

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = (v, n = 90) => { const s = typeof v === 'string' ? v : JSON.stringify(v ?? null); return s.length > n ? s.slice(0, n) + '…' : s; };

const VAULT_NAME = 'blawg';   // the vault is keyed on the password and this fixed name; there is no username
const BRANCH = 'main';

const S = {
  // in-memory only; wiped by signOut()
  vaultEnv: null, key: null, secret: null, gh: null, pf: 'all', saving: false,
  snap: null, base: M.emptyDoc(), ops: [], files: {}, readOnly: false, source: '',
  view: 'pieces', sel: null, connSel: null, artSel: null, q: '', cq: '', aq: '',
  importing: null, resolutions: {}, conflicts: [], dropped: [], lastCommit: null,
  ai: null, op: null,   // ai: {keys:{anthropic,openai}, model} for the operator, kept encrypted in this browser. op: the operator command in progress
};
let workCache = null;
function work() {
  if (!workCache) workCache = M.applyOps(S.base, S.ops, S.files);
  return workCache.doc;
}
function invalidate() { workCache = null; }

// ---------- notices / modal ----------
function notice(msg, err = false) {
  const n = $('#notice');
  if (!msg) { n.hidden = true; return; }
  if (!err && S.warn) { msg += '\nWarning: ' + S.warn; }
  S.warn = '';
  n.textContent = msg; n.className = err ? 'err' : ''; n.hidden = false;
}
function modal(html, buttons) {
  return new Promise((res) => {
    $('#modal-body').innerHTML = html;
    const bw = $('#modal-buttons'); bw.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.textContent = b.label; el.className = b.cls || ''; el.dataset.answer = b.value;
      el.onclick = () => { $('#modal').hidden = true; res(b.value); };
      bw.appendChild(el);
    }
    $('#modal').hidden = false;
    bw.lastChild && bw.lastChild.focus();
  });
}

// ---------- sign in ----------
function readVault() {
  try { return JSON.parse(localStorage.getItem(C.VAULT_KEY) || 'null'); } catch (e) { return null; }
}
function showSignIn(msg = '', err = true) {
  $('#top').hidden = true; notice('');
  const first = !readVault();
  $('#main').innerHTML = `
  <form class="signin" id="signin-form" autocomplete="off">
    <h1>blawg <span class="acc">/ edit</span></h1>
    <p class="lead">${first ? 'First time in this browser: choose a password and paste your GitHub token once. The token is stored here only, encrypted with your password.' : 'Enter your password.'}</p>
    <label>password<input id="si-pass" type="password" autocomplete="${first ? 'new-password' : 'current-password'}" required></label>
    ${first ? `
    <label>password again<input id="si-pass2" type="password" autocomplete="new-password" required></label>
    <label>GitHub fine-grained token <span class="dim">(this repo only, contents: read and write)</span><input id="si-token" type="password" autocomplete="off" spellcheck="false" required></label>
    <div class="grid2">
      <label>owner<input id="si-owner" value="WaleedaRaza" required></label>
      <label>repo<input id="si-repo" value="waleedaraza.github.io" required></label>
    </div>` : ''}
    <div id="si-msg" class="${err ? 'err' : 'ok'}">${h(msg)}</div>
    <div class="row" style="margin-top:12px">
      <button class="primary" id="si-go" type="submit">${first ? 'save and sign in' : 'sign in'}</button>
      ${first ? '' : '<button type="button" class="ghost" id="forget">forgot password</button>'}
    </div>
  </form>`;
  $('#si-pass').focus();
  $('#signin-form').onsubmit = (e) => { e.preventDefault(); first ? firstRun() : signIn(); };
  const f = $('#forget'); if (f) f.onclick = forgetDevice;
}

async function firstRun() {
  const pass = $('#si-pass').value, pass2 = $('#si-pass2').value;
  const token = $('#si-token').value.trim();
  const msg = $('#si-msg');
  msg.className = 'err';
  if (pass.length < 6) return (msg.textContent = 'Use a password of at least 6 characters.');
  if (pass !== pass2) return (msg.textContent = 'The two passwords differ.');
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) return (msg.textContent = 'That does not look like a GitHub token (github_pat_...).');
  const secret = { v: 2, token, owner: $('#si-owner').value.trim(), repo: $('#si-repo').value.trim() };
  msg.className = 'ok'; msg.textContent = 'Checking the token with GitHub…';
  const gh = new GitHub(secret);
  try { await gh.requireOwner(); }
  catch (e) {
    msg.className = 'err'; msg.textContent = `GitHub refused the token or repo: ${e.message}`; return;
  }
  msg.textContent = 'Encrypting the token…';
  const { env, key } = await C.createVault(VAULT_NAME, pass, secret);
  localStorage.setItem(C.VAULT_KEY, JSON.stringify(env));
  S.vaultEnv = env; S.key = key; S.secret = secret;
  await afterUnlock(gh);
}

async function signIn() {
  const pass = $('#si-pass').value;
  const msg = $('#si-msg');
  msg.className = 'ok'; msg.textContent = 'Unlocking…';
  $('#si-go').disabled = true;
  try {
    const { key, secret } = await C.openVault(readVault(), VAULT_NAME, pass);
    S.vaultEnv = readVault(); S.key = key; S.secret = secret;
  } catch (e) {
    $('#si-pass').value = '';
    msg.className = 'err'; msg.textContent = e.message + ' If you cannot remember it, use "forgot password".'; $('#si-go').disabled = false; return;
  }
  await afterUnlock();
}

async function afterUnlock(verified = null) {
  S.gh = verified || new GitHub(S.secret);
  $('#main').innerHTML = '<p class="dim">Loading the blog files…</p>';
  try {
    if (!verified) await S.gh.requireOwner();
    await readAi();
    await load();
    if (await openWriting(S)) activateWriting();
    else if (['#writing','#inventory'].includes(location.hash)) S.view='inventory';
    const tab=$('#tabs [data-view="inventory"]');
    tab.hidden=false; tab.textContent='Writing';
  } catch (err) {
    signOut('Could not load your saved data. No changes were made. ' + err.message); return;
  }
  $('#top').hidden = false;
  go(S.view);
}

function signOut(msg = 'Signed out. Keys wiped from memory.') {
  if(S.saving)return;
  $('#writing-publish').hidden=$('#review-site').hidden=true;
  $('#tabs [data-view="pieces"]').hidden=$('#tabs [data-view="investigations"]').hidden=false;
  $('#tabs [data-view="unsaved"]').firstChild.nodeValue='unsaved ';
  $('#pending-count').hidden=false;
  $('#notice').textContent=$('#branch-note').textContent=$('#save-state').textContent='';
  S.review=S.library=S.lastCommit=null; S.view='pieces'; S.q=S.cq=S.aq=S.warn='';
  S.device = S.inv = S.beforeGo = S.invDirty = S.flushTyping = null;
  $('#modal').hidden = true; $('#modal-body').replaceChildren(); $('#modal-buttons').replaceChildren();
  if (S.gh) S.gh.wipe();
  Object.assign(S, { key: null, secret: null, gh: null, vaultEnv: null, snap: null, base: M.emptyDoc(), ops: [], files: {}, importing: null, conflicts: [], resolutions: {}, dropped: [], ai: null, op: null });
  invalidate();
  showSignIn(msg, false);
}

async function forgetDevice() {
  const a = await modal('<h2>Reset this browser?</h2><p>This deletes the encrypted private Writing library, saved GitHub token and any unsaved changes stored in this browser. Nothing on GitHub is touched. You will choose a new password and paste a GitHub token again.</p>',
    [{ label: 'cancel', value: 'no', cls: 'ghost' }, { label: 'reset this browser', value: 'yes' }]);
  if (a !== 'yes') return;
  await clearPrivate();
  for (const k of Object.keys(localStorage)) if (k.startsWith('blawg.editor.')) localStorage.removeItem(k);
  signOut('This browser is reset. Nothing of yours is stored here now.');
}

function activateWriting() {
  invalidate();
  S.view=location.hash==='#operator'?'operator':'inventory';
  $('#tabs [data-view="pieces"]').hidden=$('#tabs [data-view="investigations"]').hidden=true;
  $('#tabs [data-view="unsaved"]').firstChild.nodeValue='Compare';
  $('#pending-count').hidden=true;
  $('#review-site').hidden=$('#writing-publish').hidden=false;
  S.source=S.readOnly?'Offline • private saves only':'This browser';
  if(S.conflicts.length || S.dropped.length) notice('GitHub changed. See Compare before publishing. Your private copy is intact.',true);
}

function importWriting() {
  const pending=localStorage.getItem(C.PENDING_KEY);
  $('#main').innerHTML=`<div class="signin" style="margin-top:0"><h2>Writing</h2>
    <p>Bring your private inventory and existing pieces into one searchable list.</p>
    <p>Save keeps your writing encrypted in this browser. Publish lets you review public changes before sending them to GitHub.</p>
    ${pending?'<p>Resolve pending changes under Unsaved first.</p>':S.readOnly?'<p>Reconnect to GitHub before importing.</p>':
     '<label>Choose your private inventory or Writing backup (.json)<input id="writing-file" type="file" accept=".json,application/json"></label>'}
    <p class="dim">Import once per browser. Use Backup before moving devices or clearing browser data. Keep that file private.</p></div>`;
  const file=$('#writing-file');
  if(file) file.onchange=async()=>{
    if(!file.files[0]||S.saving)return;
    saving(true);
    try {
      const data=JSON.parse(await file.files[0].text());
      if(!data)throw Error('Choose your private JSON file.');
      await openWriting(S,data);
      activateWriting(); go(S.view);
      if(!S.conflicts.length&&!S.dropped.length)notice('Saved privately. '+S.review.plan.sources.length+' originals available in Writing.');
    }catch(e){file.value=''; notice(e.message,true);}
    finally{saving(false);}
  };
}

function compareWriting() {
  $('#main h2').textContent='Compare';
  if(!S.conflicts.length || S.dropped.length)return;
  const btn=$('#pub-go');
  btn.hidden=false; btn.disabled=false; btn.textContent='Reconcile privately';
  btn.onclick=async()=>{
    if(S.saving)return;
    saving(true);
    try {
      const snap=await loadSnapshot(S.gh,BRANCH);
      const base=M.docFromFiles({...snap.json,bodies:snap.bodies});
      base._knownFiles=snap.files;
      const fresh=M.rebase(S.base,base,S.ops);
      if(!M.eq(S.conflicts,fresh.conflicts))throw Error('GitHub changed again. Reload to compare.');
      const rb=M.rebase(S.base,base,S.ops,S.resolutions);
      if(rb.conflicts.length || rb.dropped.length || M.applyOps(base,rb.ops,S.files).errorCount)
        throw Error('Resolve each conflict before continuing.');
      const review=await saveWriting(S,S.review.plan,rb.ops,S.files,base,snap);
      Object.assign(S,{review,snap,base,ops:rb.ops,conflicts:[],resolutions:{}});
      invalidate(); go('unsaved'); notice('Reconciled privately. Review before publishing.');
    }catch(e){notice(e.message,true);}
    finally{saving(false);}
  };
}

async function publishWriting() {
  if(!S.review?.hosted||S.saving)return;
  if(S.invDirty?.())return notice('Save this item before reviewing publication.',true);
  if(S.readOnly)return notice('Reconnect to GitHub before publishing.',true);
  if(S.conflicts.length||S.dropped.length)return notice('GitHub changed. Open Compare to review conflicts.',true);
  saving(true);
  let sha;
  try {
    const remote=await loadSnapshot(S.gh,BRANCH);
    const {base,published,ops,entries}=await publication(S,work(),remote);
    if(!entries.length)return notice('No public changes. Your drafts stay private.');
    const {writes,deletes,checkFiles}=await buildCommit(published,remote.shas);
    const prior=M.serialize(base);
    // Don't rewrite a file solely due to whitespace, or delete a Markdown
    // file outside the baseline (e.g. a manually added work in progress).
    for(const [path,body] of Object.entries(writes)){
      const bytes=typeof body==='string'?C.utf8(body):body;
      if(prior.text[path]===body || (path.startsWith('blawg/pieces/') && prior.md[path.slice(13,-3)]===body)
        || remote.shas[path]===await gitBlobSha(bytes)) delete writes[path];
    }
    const remove=deletes.filter(p=>!p.startsWith('blawg/pieces/')||Object.hasOwn(prior.md,p.slice(13,-3)));
    const blocked=M.privacyCheck(checkFiles);
    if(blocked.length)throw Error(blocked.join(' / '));
    const paths=[...Object.keys(writes),...remove];
    if(!paths.length)return notice('The public files are up to date.');
    const decision=await modal(`<h2>Publish to GitHub?</h2>
      <p>These changes will be public on ${h(S.secret.owner)}/${h(S.secret.repo)}. Drafts and editorial notes stay in this browser.</p>
      <div class="diff">${renderDiff(entries,published)}</div>
      <details><summary>Review ${paths.length} files</summary>${paths.map(p=>'<div>'+h(p)+(remove.includes(p)?' (remove)':'')+'</div>').join('')}</details>`,
      [{label:'Cancel',value:0,cls:'ghost'},{label:'Publish',value:1}]);
    if(!decision)return;
    await assertCurrentWriting(S);
    if(await S.gh.getRef(BRANCH)!==remote.head)throw Error('GitHub changed during review. Reload before publishing.');
    sha=await commitFiles(S.gh,{branch:BRANCH,head:remote.head,baseTree:remote.tree,writes,deletes:remove,message:'blawg: publish reviewed writing'});
    const snap=await loadSnapshot(S.gh,BRANCH);
    if(snap.head!==sha)throw Error('GitHub changed again. Reload before continuing.');
    const files=Object.fromEntries(Object.entries(S.files).filter(([p])=>!writes[p]));
    const next=M.docFromFiles({...snap.json,bodies:snap.bodies});
    next._knownFiles=snap.files;
    if(M.applyOps(next,ops,files).errorCount)throw Error('Reload to compare your private edits.');
    const review=await saveWriting(S,S.review.plan,ops,files,next,snap);
    Object.assign(S,{review,base:next,ops,files,snap,lastCommit:{sha,branch:BRANCH}});
    invalidate();
    notice('Published '+sha.slice(0,7)+'. Private changes are saved in this browser.');
  }catch(e){notice((sha?'Published '+sha.slice(0,7)+'. The prior private copy is intact. ':'')+e.message,true);}
  finally{saving(false);}
}

// ---------- loading ----------
function docFromSnap(snap) {
  const d = M.docFromFiles({ ...snap.json, bodies: snap.bodies });
  d._knownFiles = snap.files;
  restoreDevice(d, S.device);
  return d;
}

async function load() {
  S.readOnly = false; S.source = '';
  let snap = null;
  try {
    snap = await loadSnapshot(S.gh, BRANCH);
    if (!snap) throw new Error(`Branch "${BRANCH}" does not exist.`);
    S.source = `github ${S.secret.owner}/${S.secret.repo}@${BRANCH}`;
  } catch (e) {
    // offline / blocked: read the files this page is served with, read-only
    S.readOnly = true;
    snap = await loadSameOrigin();
    S.source = 'this site (read-only: ' + e.message + ')';
  }
  S.device = await readDevice();
  S.snap = snap;
  try { S.base = docFromSnap(snap); }
  catch(e) {
    if(!e.deviceConflict)throw e;
    // The saved private copy is still encrypted in storage. Re-enter the
    // normal pending comparison flow from the snapshot on which it was made.
    S.base=S.device.base; S.ops=S.device.ops; S.files=S.device.files;
    S.device=null; S.snap={...snap,shas:{}}; S.view='unsaved';
    notice(e.message,true);
  }
  await restorePending();
  invalidate();
}

async function loadSameOrigin() {
  const get = async (p, dflt) => {
    try { const r = await fetch(new URL(p, location.href), { cache: 'no-store' }); if (!r.ok) return dflt; return await r.json(); }
    catch (e) { return dflt; }
  };
  const json = { pieces: await get('data/pieces.json', []), connections: await get('data/connections.json', []), art: await get('data/art.json', null), groups: await get('data/groups.json', []), site: await get('data/site.json', null), sections: await get('data/sections.json', null), investigations: await get('data/investigations.json', null), featured: await get('data/featured.json', null) };
  const bodies = {};
  for (const p of json.pieces) if (p.body) {
    try { const r = await fetch(new URL(`pieces/${p.id}.md`, location.href)); if (r.ok) bodies[p.id] = await r.text(); } catch (e) { /* skip */ }
  }
  return { branch: '(site)', head: null, tree: null, shas: {}, json, bodies, files: [] };
}

// ---------- pending (encrypted, this device) ----------
async function persist() {
  invalidate(); updateBadge();
  if (local) {
    try { sessionStorage.setItem(localKey, JSON.stringify({ ops:S.ops, files:S.files })); }
    catch { notice('Tab storage is full. Export a changeset before leaving.', true); }
    return;
  }
  if (!S.key) return;
  if (!S.ops.length && !Object.keys(S.files).length) { localStorage.removeItem(C.PENDING_KEY); return; }
  const base = M.clone(S.base);
  const { iv, ct } = await C.encryptJSON(S.key, { v: 1, ops: S.ops, files: S.files, base, baseShas: S.snap.shas, baseFiles: S.snap.files, branch: S.snap.branch });
  try { localStorage.setItem(C.PENDING_KEY, JSON.stringify({ v: 1, iv, ct })); }
  catch (e) { notice('Could not store unsaved changes in this browser (storage full?). Save soon.', true); }
}
async function restorePending() {
  let env = null;
  try { env = JSON.parse(localStorage.getItem(C.PENDING_KEY) || 'null'); } catch (e) { env = null; }
  if (!env) return;
  try {
    const p = await C.decryptJSON(S.key, env.iv, env.ct);
    S.ops = p.ops || []; S.files = p.files || {};
    if (S.ops.length || Object.keys(S.files).length) {
      // keep the base these ops were made on; Publish rebases if the remote moved
      S.base = p.base; S.base.investigations ||= {intro:'', entries:[]}; S.base._knownFiles = p.baseFiles || S.snap.files;
      S.snap = { ...S.snap, shas: p.baseShas || {}, files: p.baseFiles || S.snap.files, branch: p.branch || S.snap.branch };
    }
  } catch (e) { notice('Unsaved changes on this device could not be opened and were left as they are.', true); }
}

async function addOps(ops, files = {}, plan = S.review?.plan) {
  const trial = M.applyOps(S.base, [...S.ops, ...ops], { ...S.files, ...files });
  const bad = trial.results.slice(S.ops.length).flatMap((r) => r.errors);
  if (bad.length) { notice('Not changed: ' + [...new Set(bad)].join('; '), true); return false; }
  S.warn = [...new Set(trial.results.slice(S.ops.length).flatMap((r) => r.warnings))].join('; ');
  if (S.review) {
    if (S.saving) { notice('A local save is in progress. Try again in a moment.',true); return false; }
    saving(true);
    try {
      const {revision,key}=S.review;
      if(S.review.hosted) S.review=await saveWriting(S,plan,trial.ops,{...S.files,...files});
      else {
        const saved=await reviewRequest({revision,key,plan,ops:trial.ops,files:{...S.files,...files}});
        S.review={revision:saved.revision,key,plan};
      }
    } catch (err) {
      saving(false); $('#save-state').textContent='Not saved';
      notice('Local changes were not saved. '+err.message,true); return false;
    }
    saving(false);
    S.ops=trial.ops; Object.assign(S.files,files);
    invalidate(); updateBadge();
    return true;
  }
  S.ops = trial.ops; Object.assign(S.files, files);
  await persist();
  return true;
}
function updateBadge() {
  const n = M.diff(S.base, work()).length + Object.keys(S.files).length;
  const b = $('#pending-count'); b.textContent = n; b.className = 'badge' + (n ? '' : ' zero');
  $('#branch-note').textContent = S.source;
  if (!S.saving) $('#save-state').textContent = S.invDirty?.() ? 'Unsaved edit' : S.review?.hosted ? 'Saved privately' : S.review ? 'Saved locally' : n ? `${n} ${local ? 'in this tab' : 'unsaved'}` : (local ? '' : 'saved');
}
function saving(on) { S.saving = on; if (on) $('#save-state').textContent = 'saving…'; else updateBadge(); }

// ---------- text being typed (encrypted, this browser) ----------
// {pieceId | '__new': {title, desc, body}}: what is in an open form and not saved yet.
async function readTyping() {
  try { const env = JSON.parse(localStorage.getItem(C.TYPING_KEY) || 'null'); return env && S.key ? await C.decryptJSON(S.key, env.iv, env.ct) : {}; }
  catch (e) { return {}; }
}
async function writeTyping(map) {
  if (!S.key) return;
  if (!Object.keys(map).length) { localStorage.removeItem(C.TYPING_KEY); return; }
  const { iv, ct } = await C.encryptJSON(S.key, map);
  try { localStorage.setItem(C.TYPING_KEY, JSON.stringify({ v: 1, iv, ct })); } catch (e) { /* storage full: the text is still on screen */ }
}
async function keepTyping(id, fields) { const m = await readTyping(); m[id] = fields; await writeTyping(m); }
async function dropTyping(id) { const m = await readTyping(); if (id in m) { delete m[id]; await writeTyping(m); } }

// A searchable list of pieces in the modal. Resolves a piece id, or null when cancelled.
function pickPiece(doc, exceptId) {
  return new Promise((res) => {
    $('#modal-body').innerHTML = '<h2>link to which piece?</h2><input id="lp-q" placeholder="search pieces"><div class="picker" id="lp-list" style="margin-top:6px"></div>';
    $('#modal-buttons').innerHTML = '<button class="ghost" id="lp-cancel">cancel</button>';
    const done = (v) => { $('#modal').hidden = true; res(v); };
    const draw = () => {
      const q = M.norm($('#lp-q').value);
      const items = doc.pieces.filter((p) => p.id !== exceptId && (!q || M.norm(p.title + ' ' + p.id).includes(q))).slice(0, 60);
      $('#lp-list').innerHTML = items.map((p) => `<button type="button" class="item" data-id="${h(p.id)}">${h(p.title || p.id)} ${vis(p)}</button>`).join('') || '<p class="dim" style="padding:6px">no match</p>';
      for (const b of $$('#lp-list .item')) b.onclick = () => done(b.dataset.id);
    };
    $('#lp-q').oninput = draw; $('#lp-cancel').onclick = () => done(null);
    draw(); $('#modal').hidden = false; $('#lp-q').focus();
  });
}

// ---------- views ----------
function go(view) {
  if (S.flushTyping) { S.flushTyping(); S.flushTyping = null; }
  if (S.beforeGo && !S.beforeGo()) return;
  S.beforeGo = S.invDirty = null;
  S.view = view;
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.view === view);
  updateBadge();
  if (view==='inventory' && !S.review) return importWriting();
  if (view==='inventory' && S.review) return inventoryEditor({backup:()=>privateBackup(S),$, $$, h, S, work, go, addOps, notice, pickPiece, modal, insertImage, takesImages, insertTable, previewImages, previewPicture, renderMarkdown});
  ({ pieces: viewPieces, investigations: () => investigationsEditor({ $, $$, h, S, work, go, addOps, groupOpts, notice, pickPiece, modal, insertImage, takesImages, insertTable, local, previewImages }), connections: viewConnections, art: viewArt, site: viewSite, operator: viewOperator, import: viewImport, unsaved: viewUnsaved, settings: viewSettings })[view]();
}

const typeOpts = (sel) => `<option value="">(none)</option>` + M.TYPES.map((t) => `<option ${t === sel ? 'selected' : ''}>${h(t)}</option>`).join('');
const groupOpts = (doc, sel) => `<option value="">(none)</option>` + [...doc.groups].sort((a, b) => a.order - b.order).map((g) => `<option value="${h(g.id)}" ${g.id === sel ? 'selected' : ''}>${h(g.name)}${g.hidden ? ' (hidden)' : ''}</option>`).join('');
const stateOpts = (list, sel) => list.map((s) => `<option ${s === sel ? 'selected' : ''}>${s}</option>`).join('');
const st = (s) => `<span class="st st-${s}">${s}</span>`;
const vis = (p) => `<span class="st st-${p.state === 'live' ? 'live' : 'draft'}">${p.state === 'live' ? 'shown' : 'hidden'}</span>`;

// ----- pieces -----
function viewPieces() {
  const doc = work();
  const shown = doc.pieces.filter((p) => p.state === 'live').length;
  $('#main').innerHTML = `
  <div class="split">
    <section>
      <div class="row" style="margin-bottom:8px"><input id="p-search" placeholder="search pieces" value="${h(S.q)}" class="grow" style="width:auto"><button class="alt" id="p-new">+ new</button></div>
      <div class="row seg" id="p-filter" style="margin-bottom:6px">${[['all', `all ${doc.pieces.length}`], ['shown', `shown ${shown}`], ['hidden', `hidden ${doc.pieces.length - shown}`]].map(([k, t]) => `<button type="button" data-f="${k}" class="${S.pf === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="list" id="p-list"></div>
    </section>
    <section id="p-edit"></section>
  </div>`;
  // text in the open form is put in the typing store before the form is redrawn, so nothing typed is lost
  const redraw = async () => { if (S.flushTyping) await S.flushTyping(); viewPieces(); };
  const list = () => {
    const q = M.norm(S.q), feat = doc.site.featured || [];
    const items = doc.pieces.filter((p) => (S.pf === 'all' || (S.pf === 'shown') === (p.state === 'live')) && (!q || M.norm(`${p.title} ${p.id} ${p.desc} ${(p.tags||[]).join(' ')} ${p.type || ''}`).includes(q)));
    if (S.pf === 'shown') items.sort((a,b)=>(a.coreOrder??Infinity)-(b.coreOrder??Infinity));
    $('#p-list').innerHTML = items.map((p) => `<div class="item-row"><button class="item ${p.id === S.sel ? 'on' : ''}" data-id="${h(p.id)}">${h(p.title || p.id)}<span class="meta">${h(p.tags?.join(', ')||p.state)} · ${p.bodyText.trim() ? 'has text' : 'no text'}</span></button><button type="button" class="sw star ${feat.includes(p.id) ? 'on' : ''}" data-id="${h(p.id)}" aria-pressed="${feat.includes(p.id)}" title="${feat.includes(p.id) ? 'featured in the portfolio’s Writing section: click to take it off' : 'feature this piece in the portfolio’s Writing section'}">${feat.includes(p.id) ? '★' : '☆'}</button><button type="button" class="sw vis ${p.state === 'live' ? 'on' : ''}" data-id="${h(p.id)}" aria-pressed="${p.state === 'live'}">${p.state === 'live' ? 'shown' : 'hidden'}</button></div>`).join('') || '<p class="dim" style="padding:8px">No pieces here.</p>';
    for (const b of $$('#p-list .item')) b.onclick = () => { S.sel = b.dataset.id; redraw(); };
    for (const b of $$('#p-list .star')) b.onclick = async () => {
      const p = M.piece(doc, b.dataset.id), on = !feat.includes(p.id);
      b.disabled = true;
      await commitNow([{ op: 'update', kind: 'site', set: { featured: on ? [...feat, p.id] : feat.filter((x) => x !== p.id) } }], {}, on ? `Featured on the portfolio: ${p.title}.${p.state === 'live' ? '' : ' It appears there once the piece is shown.'}` : `Off the portfolio: ${p.title}.`);
      redraw();
    };
    for (const b of $$('#p-list .vis')) b.onclick = async () => {
      const p = M.piece(doc, b.dataset.id), show = p.state !== 'live';
      if (S.review && show && !p.bodyText.trim() && !p.locked) return notice('Write the piece before showing it in Core Collections.',true);
      b.disabled = true;
      await commitNow([{ op: 'update', kind: 'piece', id: p.id, set: { state: show ? 'live' : 'draft' } }], {}, `${show ? 'Shown' : 'Hidden'}: ${p.title}.`);
      redraw();
    };
  };
  list();
  $('#p-search').oninput = (e) => { S.q = e.target.value; list(); };
  for (const b of $$('#p-filter button')) b.onclick = () => { S.pf = b.dataset.f; redraw(); };
  $('#p-new').onclick = () => { S.sel = '__new'; redraw(); };
  pieceForm(doc);
}

function pieceForm(doc) {
  const el = $('#p-edit');
  S.flushTyping = null;
  const isNew = S.sel === '__new';
  const p = isNew ? M.newPiece('') : M.piece(doc, S.sel);
  if (!p) { el.innerHTML = '<p class="dim">Pick a piece on the left, or make a new one.</p>'; return; }
  const tid = isNew ? '__new' : p.id;
  const imgSrc = (path) => (S.files[path] ? `data:image/${path.endsWith('.png') ? 'png' : 'jpeg'};base64,${S.files[path]}` : new URL('../' + path, location.href).href);
  el.innerHTML = `
  <form id="p-form" autocomplete="off">
    <div class="row" style="justify-content:space-between"><h2>${isNew ? 'new piece' : h(p.id)}</h2><label style="margin:0"><input type="checkbox" id="f-shown" ${p.state === 'live' ? 'checked' : ''}> show on the site</label></div>
    <div id="f-restored" class="okbox" hidden>Restored text you were typing that was not saved. <button type="button" class="ghost" id="f-unrestore">discard it</button></div>
    <label>title<input id="f-title" value="${h(p.title)}"></label>
    <label>desc<textarea id="f-desc" rows="2">${h(p.desc)}</textarea></label>
    <div class="grid4">
      <label>Topic tags<input id="f-tags" placeholder="Poker, Games" value="${h((p.tags||[]).join(', '))}"></label>
      <label>Core order<input type="number" min="1" step="any" id="f-order" placeholder="Last" value="${h(p.coreOrder)}"></label>
      <label>type<select id="f-type">${typeOpts(p.type)}</select></label>
      <label>preview picture<input id="f-img-file" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png"></label>
    </div>
    <details class="map-options"><summary>Map placement (optional)</summary><label>Group<select id="f-group">${groupOpts(doc, p.group)}</select></label></details>
    <div class="row" id="f-img-row">${p.img ? `<img class="thumb" src="${h(imgSrc(p.img))}" alt=""><span class="dim" id="f-img-path">${h(p.img)}</span> <button type="button" class="ghost" id="f-img-clear">remove picture</button>` : '<span class="dim" id="f-img-path">no preview picture: the first picture you add to the text becomes it</span>'}</div>
    <input type="hidden" id="f-img" value="${h(p.img || '')}">
    ${p.art.length ? `<p class="dim">art: ${p.art.map(h).join(', ')} <span>(change in art)</span></p>` : ''}
    ${p.locked ? '<p class="dim">This essay is locked: its body is ciphertext and is kept as it is.</p>' : `
    <div class="row" style="margin-bottom:6px"><button type="button" class="alt" id="f-link" disabled>link to piece</button><button type="button" class="alt" id="f-pic">insert images</button><button type="button" class="alt" id="f-tbl">insert table</button><span class="dim">select words, then "link to piece" · "insert image" puts a picture where the cursor is</span></div>
    <div class="bodybox">
      <label>body (Markdown)<textarea id="f-body" spellcheck="true">${h(p.bodyText)}</textarea></label>
      <div><div class="dim">preview</div><div class="preview" id="f-preview">${renderMarkdown(p.bodyText)}</div></div>
    </div>`}
    <div class="row" style="margin-top:12px">
      <button class="primary" type="submit" id="f-save">${isNew ? 'create and save' : 'save'}</button>
      ${isNew ? '' : '<button type="button" id="f-delete">delete piece</button>'}
      <span class="dim">${local?'local preview only':'saves straight to the site'}</span>
    </div>
  </form>`;
  const body = $('#f-body');
  const fields = () => ({ title: $('#f-title').value, desc: $('#f-desc').value, body: body ? body.value : '' });
  const saved = { title: p.title, desc: p.desc, body: body ? p.bodyText : '' };
  let timer = null;
  const flush = async () => { clearTimeout(timer); timer = null; if (!$('#p-form')) return; const f = fields(); if (M.eq(f, saved)) await dropTyping(tid); else await keepTyping(tid, f); };
  const typed = () => { clearTimeout(timer); timer = setTimeout(flush, 1500); };
  S.flushTyping = flush;
  for (const id of ['#f-title', '#f-desc']) $(id).addEventListener('input', typed);
  if (body) {
    markdownTools(body.closest('.bodybox'), body, $('#f-desc'));
    body.addEventListener('input', () => { $('#f-preview').innerHTML = renderMarkdown(body.value); previewImgs($('#f-preview')); typed(); });
    previewImgs($('#f-preview'));
    // the first picture put into the text becomes the preview picture, when there is none yet
    const firstPic = (path, img) => { if ($('#f-img').value) return; $('#f-img').value = path;
      $('#f-img-row').innerHTML = `<img class="thumb" src="data:${img.mime};base64,${S.files[path]}" alt=""><span class="dim" id="f-img-path">${h(path)} (preview picture: the first one in the text; pick another above to change it)</span>`; };
    $('#f-pic').onclick = () => insertImage(body, firstPic); takesImages(body, firstPic);
    $('#f-tbl').onclick = () => insertTable(body);
    const sel = () => { $('#f-link').disabled = body.selectionStart === body.selectionEnd; };
    for (const ev of ['select', 'keyup', 'mouseup']) body.addEventListener(ev, sel);
    $('#f-link').onclick = async () => {
      const s = body.selectionStart, raw = body.value.slice(s, body.selectionEnd), words = raw.trim();
      if (!words || /[\[\]\n]/.test(words)) return notice('Select plain words on one line, without square brackets.', true);
      const id = await pickPiece(doc, isNew ? null : p.id);
      if (!id) return;
      const lead = raw.length - raw.trimStart().length;
      body.setRangeText(`[${words}](piece:${id})`, s + lead, s + lead + words.length, 'end');
      body.dispatchEvent(new Event('input'));
      body.focus(); notice('');
    };
  }
  readTyping().then((m) => {
    const t = m[tid];
    if (!t || !$('#p-form') || S.sel !== (isNew ? '__new' : p.id) || M.eq(t, saved)) return;
    $('#f-title').value = t.title; $('#f-desc').value = t.desc;
    if (body) { body.value = t.body; $('#f-preview').innerHTML = renderMarkdown(t.body); }
    $('#f-restored').hidden = false;
    $('#f-unrestore').onclick = async () => { await dropTyping(tid); viewPieces(); };
  });
  $('#f-img-file').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const img = await prepareImage(file);
      const path = uniqueFile('blawg/img/', imageName(file.name, img.mime));
      S.files[path] = C.b64(img.bytes);
      $('#f-img').value = path;
      $('#f-img-row').innerHTML = `<img class="thumb" src="data:${img.mime};base64,${S.files[path]}" alt=""><span class="dim" id="f-img-path">${h(path)} · ${img.width}px · ${Math.round(img.bytes.length / 1024)}KB (not saved until you press ${isNew ? 'create and save' : 'save'})</span>`;
    } catch (err) { notice(err.message, true); }
  };
  const clr = $('#f-img-clear'); if (clr) clr.onclick = () => { $('#f-img').value = ''; $('#f-img-row').innerHTML = '<span class="dim">no picture (press save)</span>'; };
  $('#p-form').onsubmit = async (e) => {
    e.preventDefault();
    clearTimeout(timer);
    const shown = $('#f-shown').checked;
    const set = { title: $('#f-title').value, desc: $('#f-desc').value, type: $('#f-type').value || null, group: $('#f-group').value || null,
      state: shown ? 'live' : (isNew || p.state === 'live' ? 'draft' : p.state), img: $('#f-img').value || null };
    if ((S.review || isNew) && shown && body && !body.value.trim()) return notice('Write the piece before showing it in Core Collections.',true);
    try {
      const tags=M.normalizeTags($('#f-tags').value.split(','));
      if (tags.length || p.tags) set.tags=tags;
      if ($('#f-order').value || p.coreOrder) set.coreOrder=Number($('#f-order').value)||null;
    } catch (err) { return notice(err.message,true); }
    if (body) set.body = body.value;
    const text = body ? body.value : p.bodyText;
    const tf = textFiles(text);
    if (tf.missing.length) return notice(`Not saved: the picture ${tf.missing.join(', ')} is not on the site and was not picked in this session. Insert it again.`, true);
    const files = tf.files;
    if (set.img && S.files[set.img]) files[set.img] = S.files[set.img];
    if (isNew) {
      if (!set.title.trim()) return notice('A new piece needs a title.', true);
      const id = M.uniquePieceId(doc, set.title);
      const ops=[{ op:'create', kind:'piece', id, set }, ...M.linkOps(doc,id,text)];
      if (shown && set.coreOrder) ops.push(...positioningOps(doc,'piece',id,set.coreOrder));
      if (await commitNow(ops, files, `Saved “${set.title}”.`)) { await dropTyping('__new'); S.sel = id; viewPieces(); }
      return;
    }
    const changed = {};
    for (const [k, v] of Object.entries(set)) if (!M.eq(k === 'body' ? p.bodyText : p[k], v)) changed[k] = v;
    const links = M.linkOps(doc, p.id, text);
    if (!Object.keys(changed).length && !links.length) return notice('No changes to save.');
    const ops = [...(Object.keys(changed).length ? [{ op: 'update', kind: 'piece', id: p.id, set: changed }] : []), ...links];
    if (shown && changed.coreOrder) ops.push(...positioningOps(doc,'piece',p.id,changed.coreOrder));
    if (await commitNow(ops, files, `Saved “${set.title}”.`)) { await dropTyping(p.id); viewPieces(); }
  };
  const del = $('#f-delete');
  if (del) del.onclick = async () => {
    const trial = M.applyOps(doc, [{ op: 'delete', kind: 'piece', id: p.id }]);
    const cas = trial.results[0].cascaded.filter((c) => c.kind === 'connection');
    const names = cas.map((c) => { const k = M.conn(doc, c.id); return `<li>${h(c.id)}: ${k.ends.map((e) => h(M.piece(doc, e)?.title || e)).join(' ⇄ ')} <span class="dim">(${c.what})</span></li>`; }).join('');
    const a = await modal(`<h2>Delete “${h(p.title || p.id)}”?</h2>${cas.length ? `<p>These connections go with it:</p><ul id="del-conns">${names}</ul>` : '<p>It has no connections.</p>'}<p class="dim">${local?'Local preview only.':'This saves straight to the site.'}</p>`,
      [{ label: 'cancel', value: 'no', cls: 'ghost' }, { label: 'delete', value: 'yes' }]);
    if (a !== 'yes') return;
    if (await commitNow([{ op: 'delete', kind: 'piece', id: p.id }], {}, `Deleted “${p.title}”.`)) { await dropTyping(p.id); S.sel = null; viewPieces(); }
  };
}

// ----- pictures inside a text: pick a file, shrink it, put ![](img/name.jpg) at the cursor. The file is saved with the text. -----
const dataUrl = (path) => `data:image/${path.endsWith('.png') ? 'png' : 'jpeg'};base64,${S.files[path] || S.device?.files[path]}`;
// a preview shows a picture that is not saved yet from this browser's copy
function previewImgs(el) { for (const im of $$('img', el)) { const p = 'blawg/' + im.getAttribute('src'); if (S.files[p] || S.device?.files[p]) im.src = dataUrl(p); } }
// the picked pictures a text shows, as the files map a save needs; an unknown picture is reported
function textFiles(...texts) {
  const files = {}, missing = [];
  for (const t of texts) for (const p of M.textImages(t)) { if (S.files[p] || S.device?.files[p]) files[p] = S.files[p] || S.device.files[p]; else if (!(S.snap?.files || []).includes(p)) missing.push(p.slice(6)); }
  return { files, missing };
}
// a starter table at the cursor, on lines of its own; it is edited as text (each line a row, | between cells, |---|---| second)
function insertTable(ta) {
  const s0 = ta.selectionStart, e0 = ta.selectionEnd, before = ta.value.slice(0, s0), after = ta.value.slice(e0);
  const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n', post = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  ta.setRangeText(`${pre}| Column | Column |\n|---|---|\n| cell | cell |\n| cell | cell |${post}`, s0, e0, 'end');
  ta.dispatchEvent(new Event('input')); ta.focus();
}
// Pictures into a text box, where the cursor is: one or many at once, from the button, dropped on the box, or pasted.
// Each is shrunk to the site's limits and saved with the text. onAdd(path, img) hears about each one (the piece form uses it for the preview picture).
async function addImages(ta, fileList, onAdd) {
  const files = [...fileList].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png)$/i.test(f.name)); if (!files.length) return;
  const added = [], failed = [];
  for (const file of files) {
    try {
      const img = await prepareImage(file);
      const path = uniqueFile('blawg/img/', imageName(file.name && !/^image\.(png|jpe?g)$/i.test(file.name) ? file.name : 'picture', img.mime));
      S.files[path] = C.b64(img.bytes); added.push({ path, kb: Math.round(img.bytes.length / 1024) }); if (onAdd) onAdd(path, img);
    } catch (err) { failed.push(`${file.name || 'a picture'}: ${err.message}`); }
  }
  if (added.length) {
    const s0 = ta.selectionStart, e0 = ta.selectionEnd, alt = added.length === 1 ? ta.value.slice(s0, e0).replace(/[\[\]\n]/g, ' ').trim() : '';
    const before = ta.value.slice(0, s0), after = ta.value.slice(e0);
    const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n', post = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    ta.setRangeText(pre + added.map((x) => `![${alt}](${x.path.slice(6)})`).join('\n\n') + post, s0, e0, 'end');
    ta.dispatchEvent(new Event('input')); ta.focus();
  }
  if (failed.length) notice(failed.join(' · '), true);
  else if (added.length === 1) notice(`Picture added: ${added[0].path.slice(6)} · ${added[0].kb}KB. It is saved when you press save.`);
  else notice(`${added.length} pictures added (${added.reduce((n, x) => n + x.kb, 0)}KB). They are saved when you press save. Cut and paste a line to move a picture.`);
}
async function previewPicture(file) {
  const img=await prepareImage(file);
  const path=uniqueFile('blawg/img/',imageName(file.name,img.mime));
  S.files[path]=C.b64(img.bytes);
  return path;
}
function insertImage(ta, onAdd) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.jpg,.jpeg,.png,image/jpeg,image/png';
  inp.onchange = () => addImages(ta, inp.files, onAdd);
  inp.click();
}
// dropping pictures on a text box, or pasting one, adds them at the cursor
function takesImages(ta, onAdd) {
  ta.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); ta.classList.add('drop'); } });
  ta.addEventListener('dragleave', () => ta.classList.remove('drop'));
  ta.addEventListener('drop', (e) => { ta.classList.remove('drop'); const f = e.dataTransfer && e.dataTransfer.files; if (f && f.length) { e.preventDefault(); addImages(ta, f, onAdd); } });
  ta.addEventListener('paste', (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])].filter((x) => /^image\//.test(x.type)); if (f.length) { e.preventDefault(); addImages(ta, f, onAdd); } });
}

function uniqueFile(dir, name) {
  const known = new Set([...(S.snap?.files || []), ...Object.keys(S.device?.files || {}), ...Object.keys(S.files)]);
  let path = dir + name, n = 2;
  const [b, ext] = [name.replace(/\.[a-z]+$/, ''), name.split('.').pop()];
  while (known.has(path)) path = `${dir}${b}-${n++}.${ext}`;
  return path;
}

// ----- connections -----
function viewConnections() {
  const doc = work();
  const t = (id) => M.piece(doc, id)?.title || id;
  $('#main').innerHTML = `
  <div class="split">
    <section>
      <div class="row" style="margin-bottom:8px"><span class="grow dim">${doc.connections.length} connections</span><button class="alt" id="c-new">+ new</button></div>
      <div class="list" id="c-list">${doc.connections.map((c) => `<button class="item ${c.id === S.connSel ? 'on' : ''}" data-id="${h(c.id)}">${c.ends.map((e) => h(t(e))).join(' ⇄ ')} ${st(c.state)}<span class="meta">${h(c.id)}${c.label ? ' · ' + h(c.label) : ''}</span></button>`).join('') || '<p class="dim" style="padding:8px">No connections yet.</p>'}</div>
    </section>
    <section id="c-edit"></section>
  </div>`;
  for (const b of $$('#c-list .item')) b.onclick = () => { S.connSel = b.dataset.id; viewConnections(); };
  $('#c-new').onclick = () => { S.connSel = '__new'; viewConnections(); };
  connForm(doc);
}

function connForm(doc) {
  const el = $('#c-edit');
  const isNew = S.connSel === '__new';
  const c = isNew ? { id: '', ends: [], text: '', label: '', state: 'draft', quotes: {} } : M.conn(doc, S.connSel);
  if (!c) { el.innerHTML = '<p class="dim">Pick a connection, or make a new one.</p>'; return; }
  let ends = [...c.ends];
  let quotes = { ...(c.quotes || {}) };
  el.innerHTML = `
  <form id="c-form" autocomplete="off">
    <h2>${isNew ? 'new connection' : h(c.id)}</h2>
    <div class="dim">ends (2 or more)</div>
    <div class="chips" id="c-ends"></div>
    <label>add a piece<input id="c-search" placeholder="search pieces"></label>
    <div class="picker" id="c-pick"></div>
    <h3 style="margin-top:14px">passages <span class="dim">(optional: select text in a body, then anchor it; or just link the pieces)</span></h3>
    <div class="passages" id="c-passages"></div>
    <label style="margin-top:12px">his text <span class="dim">(empty is fine for a draft)</span><textarea id="c-text" rows="5">${h(c.text)}</textarea></label>
    <div class="grid2">
      <label>label <span class="dim">(optional)</span><input id="c-label" value="${h(c.label)}"></label>
      <label>state<select id="c-state">${stateOpts(M.CONN_STATES, c.state)}</select></label>
    </div>
    <div class="row"><button class="primary" type="submit" id="c-save">${isNew ? 'create connection' : 'save'}</button>${isNew ? '' : '<button type="button" id="c-delete">delete connection</button>'}</div>
  </form>`;
  const drawEnds = () => {
    $('#c-ends').innerHTML = ends.map((e) => `<span class="chip">${h(M.piece(doc, e)?.title || e)}<button type="button" data-id="${h(e)}" aria-label="remove">×</button></span>`).join('') || '<span class="dim">none yet</span>';
    for (const b of $$('#c-ends button')) b.onclick = () => { ends = ends.filter((x) => x !== b.dataset.id); dropQuote(b.dataset.id); drawEnds(); drawPick(); };
    drawPassages();
  };
  const dropQuote = (id) => { quotes = Object.fromEntries(Object.entries(quotes).filter(([k]) => k !== id)); };
  // each end's body as plain source text, so a selection is the exact Markdown text the quote must match
  const drawPassages = () => {
    const box = $('#c-passages');
    if (!ends.length) { box.innerHTML = '<p class="dim">Add ends first.</p>'; return; }
    box.innerHTML = ends.map((id, i) => {
      const p = M.piece(doc, id), body = p?.locked ? '' : (p?.bodyText || ''), q = quotes[id];
      const cls = i === 0 ? 'hl-first' : 'hl-other';
      let shown = h(body);
      const at = q ? body.indexOf(q) : -1;
      if (at >= 0) shown = h(body.slice(0, at)) + `<mark class="${cls}">${h(q)}</mark>` + h(body.slice(at + q.length));
      const chk = q ? M.quoteCheck(doc, { id: c.id || 'new', ends, quotes: { [id]: q } }) : { errors: [], warnings: [] };
      return `<div class="passage" data-id="${h(id)}">
        <div class="ptitle ${i === 0 ? 'acc' : 'acc2'}">${h(p?.title || id)} ${p ? vis(p) : ''}</div>
        <div class="qbody" data-id="${h(id)}">${body.trim() ? shown : `<span class="dim">${p?.locked ? 'locked essay: no passage to pick' : 'no body yet'}</span>`}</div>
        <div class="qnow">${q ? `anchored: <mark class="${cls}">${h(q.length > 160 ? q.slice(0, 160) + '\u2026' : q)}</mark>` : '<span class="dim">no passage anchored</span>'}</div>
        ${[...chk.errors.map((m) => `<div class="err">${h(m)}</div>`), ...chk.warnings.map((m) => `<div class="dim">warning: ${h(m)}</div>`)].join('')}
        <div class="row"><button type="button" class="alt q-anchor" data-id="${h(id)}" ${body.trim() ? '' : 'disabled'}>anchor this passage</button><button type="button" class="ghost q-clear" data-id="${h(id)}" ${q ? '' : 'disabled'}>clear</button></div>
      </div>`;
    }).join('');
    for (const b of $$('#c-passages .q-anchor')) b.onclick = () => {
      const sel = window.getSelection();
      const bodyEl = $(`#c-passages .qbody[data-id="${CSS.escape(b.dataset.id)}"]`);
      if (!sel || sel.isCollapsed || !bodyEl.contains(sel.anchorNode) || !bodyEl.contains(sel.focusNode)) return notice('Select some text inside that piece\'s body first.', true);
      const text = sel.toString().trim();
      if (!text) return notice('Select some text first.', true);
      quotes[b.dataset.id] = text; sel.removeAllRanges(); notice(''); drawPassages();
    };
    for (const b of $$('#c-passages .q-clear')) b.onclick = () => { dropQuote(b.dataset.id); drawPassages(); };
  };
  const drawPick = () => {
    const q = M.norm($('#c-search').value);
    const items = doc.pieces.filter((p) => !ends.includes(p.id) && (!q || M.norm(p.title + ' ' + p.id).includes(q))).slice(0, 60);
    $('#c-pick').innerHTML = items.map((p) => `<button type="button" class="item" data-id="${h(p.id)}">${h(p.title || p.id)} ${vis(p)}</button>`).join('') || '<p class="dim" style="padding:6px">no match</p>';
    for (const b of $$('#c-pick .item')) b.onclick = () => { ends.push(b.dataset.id); drawEnds(); drawPick(); };
  };
  drawEnds(); drawPick();
  $('#c-search').oninput = drawPick;
  $('#c-form').onsubmit = async (e) => {
    e.preventDefault();
    const set = { ends: [...ends], text: $('#c-text').value, label: $('#c-label').value, state: $('#c-state').value, quotes: Object.fromEntries(Object.entries(quotes).filter(([k]) => ends.includes(k))) };
    if (isNew && !Object.keys(set.quotes).length) set.quotes = undefined;
    if (set.quotes === undefined) Reflect.deleteProperty(set, 'quotes');
    if (isNew) {
      const id = M.nextConnId(doc);
      if (await commitNow([{ op: 'create', kind: 'connection', id, set }], {}, `Saved ${id}.`)) { S.connSel = id; viewConnections(); }
      return;
    }
    const changed = {};
    for (const [k, v] of Object.entries(set)) if (!M.eq(k === 'quotes' ? (c.quotes || {}) : c[k], v)) changed[k] = v;
    if (!Object.keys(changed).length) return notice('No changes to save.');
    if (await commitNow([{ op: 'update', kind: 'connection', id: c.id, set: changed }], {}, `Saved ${c.id}.`)) viewConnections();
  };
  const del = $('#c-delete');
  if (del) del.onclick = async () => {
    const a = await modal(`<h2>Delete connection ${h(c.id)}?</h2><p>${c.ends.map((e) => h(M.piece(doc, e)?.title || e)).join(' ⇄ ')}</p>`, [{ label: 'cancel', value: 'no', cls: 'ghost' }, { label: 'delete', value: 'yes' }]);
    if (a !== 'yes') return;
    if (await commitNow([{ op: 'delete', kind: 'connection', id: c.id }], {}, `Deleted ${c.id}.`)) { S.connSel = null; viewConnections(); }
  };
}

// The same Markdown and image handling for home-page text and per-artwork captions.
function previewPassage(box, preview) {
  const draw = () => { preview.innerHTML = renderMarkdown(box.value); previewImgs(preview); };
  box.addEventListener('input', draw);
  takesImages(box);
  draw();
}

let mediaIndex;
async function showArtwork(a, host) {
  if (a.kind === 'img') {
    const img = document.createElement('img');
    img.alt = a.name;
    img.src = S.files[a.src] ? dataUrl(a.src) : new URL('../' + a.src, location.href).href;
    host.appendChild(img);
    return;
  }
  // Show the same pre-rendered ASCII animation as the reader when one is available.
  if (location.protocol === 'file:') return;
  mediaIndex ||= fetch('media/index.json').then((r) => r.ok ? r.json() : {}).catch(() => ({}));
  const media = (await mediaIndex)[a.id];
  if (!host.isConnected || !media || !/^[a-z0-9-]+$/.test(media.dir)) return;
  const player = document.createElement('video');
  player.controls = true; player.muted = true; player.playsInline = true;
  player.preload = 'none'; player.setAttribute('aria-label', a.name);
  player.poster = 'media/' + media.dir + '/poster.jpg';
  player.src = 'media/' + media.dir + '/loop.mp4';
  host.appendChild(player);
}

// ----- art -----
function viewArt() {
  const doc = work();
  const position = $('#a-list')?.scrollTop || 0;
  if (!M.artItem(doc, S.artSel)) S.artSel = doc.art.gallery[0] || doc.art.library[0]?.id;
  S.beforeGo = null;
  const used = (id) => doc.pieces.filter((p) => p.art.includes(id)).length;
  const inLib = new Set(doc.art.library.map((a) => a.src));
  const asciiFiles = (S.snap?.files || []).filter((f) => /^assets\/ascii\/[a-z0-9-]+\.js$/.test(f) && !inLib.has(f));
  const artFiles = (S.snap?.files || []).filter((f) => M.ART_IMG_RE.test(f) && !inLib.has(f));
  $('#main').innerHTML = `
  <div class="split">
    <section>
      <h3>library</h3>
      <div class="list" id="a-list">${doc.art.library.map((a) => `<button class="item ${a.id === S.artSel ? 'on' : ''}" data-id="${h(a.id)}">${h(a.name)} <span class="st">${a.kind}</span>${doc.art.gallery.includes(a.id) ? ' <span class="st st-live">gallery</span>' : ''}<span class="meta">${h(a.src)} · ${used(a.id)} essays</span></button>`).join('') || '<p class="dim" style="padding:8px">Library is empty.</p>'}</div>
      <h3 style="margin-top:16px">add</h3>
      <label>upload JPG or PNG<input id="a-file" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png"></label>
      <label>name<input id="a-name" placeholder="name for the library"></label>
      <div id="a-up-note" class="dim"></div>
      <button class="alt" id="a-upload" disabled>add picture to library</button>
      <label style="margin-top:14px">ASCII art file<select id="a-ascii"><option value="">(pick a file in assets/ascii/)</option>${[...asciiFiles, ...artFiles].map((f) => `<option>${h(f)}</option>`).join('')}</select></label>
      <button class="alt" id="a-add-file">add file to library</button>
    </section>
    <section id="a-edit"></section>
  </div>`;
  $('#a-list').scrollTop = position;
  for (const b of $$('#a-list .item')) b.onclick = () => {
    if (S.beforeGo && !S.beforeGo()) return;
    S.artSel = b.dataset.id; viewArt();
    if (matchMedia('(max-width: 860px)').matches) $('#a-edit').scrollIntoView();
  };
  let prepared = null;
  $('#a-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      prepared = await prepareImage(f);
      prepared.path = uniqueFile('blawg/art/', imageName($('#a-name').value || f.name, prepared.mime));
      if (!$('#a-name').value) $('#a-name').value = f.name.replace(/\.[a-z]+$/i, '');
      $('#a-up-note').innerHTML = `<img class="thumb" src="data:${prepared.mime};base64,${C.b64(prepared.bytes)}" alt=""><span id="a-up-info">${h(prepared.path)} · ${prepared.width}×${prepared.height} · ${Math.round(prepared.bytes.length / 1024)}KB</span>`;
      $('#a-upload').disabled = false;
    } catch (err) { notice(err.message, true); }
  };
  $('#a-upload').onclick = async () => {
    if (!prepared) return;
    if (S.beforeGo && !S.beforeGo()) return;
    const name = $('#a-name').value.trim() || prepared.path;
    const id = uniqueArtId(doc, M.slug(name));
    const b = C.b64(prepared.bytes);
    if (await commitNow([{ op: 'create', kind: 'art', id, set: { name, kind: 'img', src: prepared.path } }], { [prepared.path]: b }, `Saved ${prepared.path}.`)) { S.artSel = id; viewArt(); }
  };
  $('#a-add-file').onclick = async () => {
    const src = $('#a-ascii').value; if (!src) return;
    if (S.beforeGo && !S.beforeGo()) return;
    const base = src.split('/').pop().replace(/\.[a-z]+$/, '');
    const id = uniqueArtId(doc, base);
    if (await commitNow([{ op: 'create', kind: 'art', id, set: { name: base.replace(/-/g, ' '), kind: src.endsWith('.js') ? 'ascii' : 'img', src } }], {}, 'Saved.')) { S.artSel = id; viewArt(); }
  };
  artForm(doc);
}
function uniqueArtId(doc, base) { let id = base || 'art', n = 2; while (M.artItem(doc, id)) id = `${base}-${n++}`; return id; }

function artForm(doc) {
  const el = $('#a-edit');
  const a = M.artItem(doc, S.artSel);
  if (!a) { el.innerHTML = '<p class="dim">Choose an artwork to edit its caption and assignments.</p>'; return; }
  const chosen = new Set(doc.pieces.filter((p) => p.art.includes(a.id)).map((p) => p.id));
  el.innerHTML = `
  <h2>${h(a.name)}</h2><p class="dim">${h(a.id)} · ${h(a.src)}</p>
  <div class="art-copy">
    <div id="a-artwork"></div>
    <div>
      <label>Caption for this artwork (Markdown)<textarea id="a-caption" rows="4" spellcheck="true">${h(a.caption || '')}</textarea></label>
      <p class="dim">Edit the introduction shared by all artwork in Site.</p>
      <div class="preview" id="a-caption-preview" aria-label="Caption preview"></div>
    </div>
  </div>
  <div class="row"><button class="primary" id="a-apply">Save artwork</button>
    <button id="a-caption-image">Insert image</button><button id="a-caption-link">Link a piece</button></div>
  <h3>essays <span class="dim" id="a-count">(${chosen.size} ticked)</span></h3>
  <input id="a-search" placeholder="search essays" value="${h(S.aq)}">
  <div class="picker" id="a-pieces" style="margin-top:6px"></div>
  <h3 style="margin-top:14px">type default</h3>
  <div class="grid4" id="a-types">${M.TYPES.map((t) => `<label><input type="checkbox" value="${h(t)}" ${doc.art.assign.type[t] === a.id ? 'checked' : ''}> ${h(t)}</label>`).join('')}</div>
  <h3>group art</h3>
  <div class="grid4" id="a-groups">${doc.groups.map((g) => `<label><input type="checkbox" value="${h(g.id)}" ${doc.art.assign.group[g.id] === a.id ? 'checked' : ''}> ${h(g.name)}</label>`).join('') || '<span class="dim">no groups</span>'}</div>
  <label><input type="checkbox" id="a-gallery" ${doc.art.gallery.includes(a.id) ? 'checked' : ''}> in the public gallery</label>
  <div class="row"><button id="a-save-assignments">Save artwork and assignments</button><button id="a-delete">remove from library</button></div>`;
  showArtwork(a, $('#a-artwork'));
  const caption = $('#a-caption');
  markdownTools(caption.closest('label'), caption);
  previewPassage(caption, $('#a-caption-preview'));
  $('#a-caption-image').onclick = () => insertImage(caption);
  $('#a-caption-link').onclick = async () => {
    const id = await pickPiece(doc);
    if (!id) return;
    const start = caption.selectionStart, end = caption.selectionEnd;
    const label = (caption.value.slice(start, end) || M.piece(doc, id).title).replace(/[\[\]\n]/g, ' ');
    caption.setRangeText(`[${label}](piece:${id})`, start, end, 'end');
    caption.dispatchEvent(new Event('input')); caption.focus();
  };
  S.beforeGo = () => caption.value === (a.caption || '') || confirm('Discard the unsaved caption?');
  const draw = () => {
    const q = M.norm(S.aq);
    $('#a-pieces').innerHTML = doc.pieces.filter((p) => !q || M.norm(p.title + ' ' + p.id).includes(q)).map((p) => `<label><input type="checkbox" value="${h(p.id)}" ${chosen.has(p.id) ? 'checked' : ''}> ${h(p.title || p.id)} ${vis(p)}</label>`).join('');
    for (const cb of $$('#a-pieces input')) cb.onchange = () => { cb.checked ? chosen.add(cb.value) : chosen.delete(cb.value); $('#a-count').textContent = `(${chosen.size} ticked)`; };
  };
  draw();
  $('#a-search').oninput = (e) => { S.aq = e.target.value; draw(); };
  $('#a-save-assignments').onclick = $('#a-apply').onclick = async () => {
    const ops = [];
    if (caption.value !== (a.caption || '')) ops.push({ op: 'update', kind: 'art', id: a.id, set: { caption: caption.value } });
    for (const p of doc.pieces) {
      const has = p.art.includes(a.id), want = chosen.has(p.id);
      if (has !== want) ops.push({ op: 'assign', kind: 'art', target: 'piece', key: p.id, art: want ? [...p.art, a.id] : p.art.filter((x) => x !== a.id) });
    }
    for (const cb of $$('#a-types input')) {
      const cur = doc.art.assign.type[cb.value];
      if (cb.checked && cur !== a.id) ops.push({ op: 'assign', kind: 'art', target: 'type', key: cb.value, art: [a.id] });
      if (!cb.checked && cur === a.id) ops.push({ op: 'assign', kind: 'art', target: 'type', key: cb.value, art: [] });
    }
    for (const cb of $$('#a-groups input')) {
      const cur = doc.art.assign.group[cb.value];
      if (cb.checked && cur !== a.id) ops.push({ op: 'assign', kind: 'art', target: 'group', key: cb.value, art: [a.id] });
      if (!cb.checked && cur === a.id) ops.push({ op: 'assign', kind: 'art', target: 'group', key: cb.value, art: [] });
    }
    const inG = doc.art.gallery.includes(a.id), wantG = $('#a-gallery').checked;
    if (inG !== wantG) ops.push({ op: 'assign', kind: 'art', target: 'gallery', key: '', art: wantG ? [...doc.art.gallery, a.id] : doc.art.gallery.filter((x) => x !== a.id) });
    if (!ops.length) return notice('No artwork changes.');
    const tf = textFiles(caption.value);
    if (tf.missing.length) return notice('Insert the missing picture again. ' + tf.missing.join(', '), true);
    if (await commitNow(ops, tf.files, 'Saved the artwork.')) viewArt();
  };
  $('#a-delete').onclick = async () => {
    const n = doc.pieces.filter((p) => p.art.includes(a.id)).length;
    const ans = await modal(`<h2>Remove “${h(a.name)}” from the library?</h2><p>It is unassigned from ${n} essays and every default. The file stays in the repo.</p>`, [{ label: 'cancel', value: 'no', cls: 'ghost' }, { label: 'remove', value: 'yes' }]);
    if (ans === 'yes' && await commitNow([{ op: 'delete', kind: 'art', id: a.id }], {}, 'Removed from the library.')) { S.artSel = null; viewArt(); }
  };
}

// ----- import / export -----
function renderDiff(entries, doc) {
  if (!entries.length) return '<p class="dim">no changes</p>';
  const cls = { '+': 's-plus', '~': 's-tilde', '-': 's-minus' };
  const sym = { '+': '+', '~': '~', '-': '−' };
  const val = (f, v) => (f === 'body' ? `${String(v || '').length} chars` : h(short(v)));
  return entries.map((e) => `<div class="e" data-sign="${e.sign}" data-kind="${e.kind}" data-id="${h(e.id)}"><span class="sgn ${cls[e.sign]}">${sym[e.sign]}</span>${e.kind} <b>${h(e.label || e.id)}</b> <span class="dim">${h(e.id)}</span>${e.cascaded ? ' <span class="cas">(goes with a deleted piece)</span>' : ''}
    ${e.fields.map((f) => `<span class="f">${h(f.f)}: ${e.sign === '+' ? '' : `<span class="old">${val(f.f, f.old)}</span> → `}${val(f.f, f.new)}</span>`).join('')}</div>`).join('');
}

function viewImport() {
  $('#main').innerHTML = `
  <h2>import</h2>
  <p class="dim">Drop or paste a changeset .json, or a .md with a front-matter header. ${S.review?'Review each change before saving locally.':'Nothing changes until you accept, and accepting only adds to your unsaved changes.'}</p>
  <div class="drop" id="i-drop">drop a .json or .md file here, or <label style="display:inline;color:var(--acc2);cursor:pointer"><u>choose a file</u><input type="file" id="i-file" accept=".json,.md,application/json,text/markdown,text/plain" hidden></label></div>
  <label>or paste<textarea id="i-text" rows="7" spellcheck="false" placeholder='{"changeset":1,"author":"claude","ops":[...]}'></textarea></label>
  <div class="row"><button class="alt" id="i-check">check</button></div>
  <div id="i-result"></div>
  <h2 style="margin-top:28px">export</h2>
  <p class="dim">${S.review?'Private working changeset. Includes native drafts and edit history. Use Writing → Backup to keep the full editorial plan.':'Your unsaved changes as a changeset, in the same format Import reads.'}</p>
  <div class="row"><button class="alt" id="x-export">export changes as changeset</button><a id="x-download" hidden download="blawg-changeset.json">download blawg-changeset.json</a></div>
  <pre class="out" id="x-out" hidden></pre>`;
  let fname = '';
  const drop = $('#i-drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) { fname = f.name; $('#i-text').value = await f.text(); check(); } };
  $('#i-file').onchange = async (e) => { const f = e.target.files[0]; if (f) { fname = f.name; $('#i-text').value = await f.text(); check(); } };
  $('#i-text').oninput = () => { fname = ''; S.importing=null;$('#i-result').innerHTML=''; };
  $('#i-check').onclick = () => check();
  const check = () => {
    const doc = work();
    const out = $('#i-result');
    let cs;
    try {
      if(S.review && $('#i-text').value.trim().startsWith('{')){
        const batch=JSON.parse($('#i-text').value);
        if(Array.isArray(batch.ops)&&batch.ops.some(o=>o.kind==='inventory'))return showLocalChanges(batch,out);
      }
      const parsed = M.parseImport($('#i-text').value, fname);
      cs = parsed.kind === 'md' ? M.mdToChangeset(parsed.text, doc) : parsed.changeset;
    } catch (e) { S.importing = null; out.innerHTML = `<div class="errbox" id="i-errors">${h(e.message)}</div>`; return; }
    const top = M.checkChangeset(cs);
    const ops = Array.isArray(cs?.ops) ? cs.ops : [];
    const files = (cs && typeof cs.files === 'object' && !Array.isArray(cs.files)) ? cs.files : {};
    const trial = M.applyOps(doc, ops, { ...S.files, ...files });
    const cascaded = trial.results.flatMap((r) => r.cascaded);
    const nerr = top.length + trial.errorCount;
    S.importing = nerr ? null : { cs, ops, files };
    const opLine = (op, r, i) => `<div class="op" data-ok="${r.errors.length ? 0 : 1}"><span class="${r.errors.length ? 'err' : 'ok'}">${r.errors.length ? '✗' : '✓'}</span> ${i + 1}. ${h(op?.op)} ${h(op?.kind)} ${h(op?.id ?? op?.key ?? '')}${r.errors.map((x) => `<span class="f err">${h(x)}</span>`).join('')}${(r.warnings || []).map((x) => `<span class="f warn">warning: ${h(x)}</span>`).join('')}</div>`;
    out.innerHTML = `
      ${top.length ? `<div class="errbox" id="i-errors">${top.map(h).join('\n')}</div>` : ''}
      ${trial.errorCount ? `<div class="errbox" id="i-errors-ops">${trial.errorCount} problem(s) found. Fix the file and check again; nothing was applied.</div>` : ''}
      <h3>${ops.length} op(s)${cs?.author ? ` from ${h(cs.author)}` : ''}${cs?.note ? ` · ${h(cs.note)}` : ''}</h3>
      <div class="ops" id="i-ops">${ops.map((op, i) => opLine(op, trial.results[i], i)).join('')}</div>
      ${nerr ? '' : `<h3 style="margin-top:12px">what changes</h3><div class="diff" id="i-diff">${renderDiff(M.diff(doc, trial.doc, cascaded), trial.doc)}</div>`}
      <div class="row"><button class="primary" id="i-accept" ${nerr ? 'disabled' : ''}>${S.review?'Save locally':'accept into unsaved changes'}</button><button class="ghost" id="i-discard">discard</button></div>`;
    $('#i-accept').onclick = async () => {
      if (!S.importing) return;
      if (await addOps(S.importing.ops, S.importing.files)) { S.importing = null; notice(S.review?'Saved locally.':`Imported ${ops.length} op(s) into unsaved changes.`); go('unsaved'); }
    };
    $('#i-discard').onclick = () => { S.importing = null; out.innerHTML = ''; $('#i-text').value = ''; };
  };
  $('#x-export').onclick = () => {
    const cs = M.changeset(S.ops, S.files);
    const txt = JSON.stringify(cs, null, 2);
    const a = $('#x-download');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.hidden = false;
    const o = $('#x-out'); o.textContent = txt; o.hidden = false;
  };
}

// ----- publish -----
async function gitBlobSha(bytes) {
  const head = C.utf8(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Build everything one commit would hold for the current work doc.
async function buildCommit(doc, remoteShas) {
  const ser = M.serialize(doc);
  const writes = { ...ser.text };
  const checkFiles = { ...ser.text };
  for (const [id, text] of Object.entries(ser.md)) {
    const p = M.PATHS.md(id);
    checkFiles[p] = text;
    if (remoteShas[p] !== await gitBlobSha(C.utf8(text))) writes[p] = text;
  }
  const deletes = Object.keys(remoteShas).filter((p) => /^blawg\/pieces\/.+\.md$/.test(p) && !(p.slice(13, -3) in ser.md));
  const referenced = new Set([...doc.pieces.map((p) => p.img), ...doc.art.library.map((a) => a.src), ...M.docTextImages(doc)]);
  for (const [p, b] of Object.entries({ ...S.device?.files, ...S.files })) if (referenced.has(p)) {
    const bytes = C.unb64(b);
    if ((S.review?.hosted || S.device?.files[p]) && remoteShas[p] && remoteShas[p] !== await gitBlobSha(bytes)) {
      throw new Error('A different image already exists at ' + p + '. Reinsert the picture under a new name.');
    }
    writes[p] = bytes; checkFiles[p] = { bytes: bytes.length };
  }
  // the plain pages (the blog as ordinary HTML, for browsers that cannot run the full page) are rewritten in the same commit
  if (window.BlawgMD && S.gh) {
    try {
      const ix = remoteShas['blawg/index.html'] ? await S.gh.getText(remoteShas['blawg/index.html']) : null;
      const st = await staticChanges(staticFiles(ser, window.BlawgMD.render, ix), remoteShas);
      Object.assign(writes, st.writes); Object.assign(checkFiles, st.writes); deletes.push(...st.deletes);
    } catch (e) { throw new Error('Could not update the plain reading pages. ' + e.message); }
  }
  return { writes, deletes, checkFiles };
}

function commitMessage(entries, nfiles) { return `blawg editor: save (${M.summarize(entries, nfiles)})`; }

// One commit to main holding every unsaved change.
// Resolves {ok:true, sha} | {ok:false, conflicts:true} | {ok:false, blocked:[reasons]} | {ok:false, error}
async function pushToMain(retry = 0) {
  if(S.review) return {ok:false,error:'Use Publish to review reader changes.'};
  if (local) return { ok:false, error:'Local preview. No GitHub access.' };
  if (S.readOnly) return { ok: false, error: 'GitHub is not reachable from this browser.' };
  if (S.conflicts.length && S.conflicts.some((c) => !S.resolutions[c.key])) return { ok: false, conflicts: true };
  try {
    const remote = await loadSnapshot(S.gh, BRANCH);
    if (!remote) throw new Error(`Branch "${BRANCH}" does not exist.`);
    if (changedPaths(S.snap.shas, remote.shas).length) {
      const newBase = docFromSnap(remote);
      const rb = M.rebase(S.base, newBase, S.ops, S.resolutions);
      if (rb.dropped.length) {
        throw new Error('A target changed remotely. Export changes and reconcile before saving. ' + rb.dropped.map(d => d.why).join(' '));
      }
      if (rb.conflicts.length) { S.conflicts = rb.conflicts; return { ok: false, conflicts: true }; }
      S.base = newBase; S.ops = rb.ops; S.dropped = rb.dropped; S.snap = remote; S.conflicts = []; S.resolutions = {};
      await persist();
    }
    const doc = work();
    if (workCache.errorCount) throw new Error('Some unsaved changes no longer apply to the current files.');
    const entries = M.diff(S.base, doc);
    const nfiles = Object.keys(S.files).length;
    if (!entries.length && !nfiles) { S.ops = []; await persist(); return { ok: true, sha: null }; }
    const remoteBase=M.docFromFiles({...remote.json,bodies:remote.bodies});
    const published=publicDoc(remoteBase,doc);
    const publicChanges=M.diff(remoteBase,published);
    const { writes, deletes, checkFiles } = await buildCommit(published, remote.shas);
    const blocked = M.privacyCheck(checkFiles);
    if (blocked.length) return { ok: false, blocked };
    const localOnly = !publicChanges.length && !Object.keys(S.files).some(p => p in writes);
    if(!localOnly) {
      const decision = await modal('<h2>Review public changes</h2><p>Only the changes below will go to GitHub. Drafts stay encrypted on this device.</p><div class="diff">'+renderDiff(publicChanges,published)+'</div>',
        [{label:'Cancel',value:'no',cls:'ghost'}, {label:'Publish changes',value:'yes'}]);
      if (decision !== 'yes') return { ok:false, error:'Save cancelled.' };
    }
    const previous = S.device;
    await writeDevice(deviceCopy(doc, { ...S.device?.files, ...S.files },published));
    let sha;
    try {
      if (!localOnly) sha = await commitFiles(S.gh, { branch: BRANCH, head: remote.head, baseTree: remote.tree, writes, deletes, message: commitMessage(publicChanges, Object.keys(writes).length) });
    } catch (e) {
      await writeDevice(previous); throw e;
    }
    S.lastCommit = sha ? { sha, branch: BRANCH } : null;
    S.ops = []; S.files = {}; S.dropped = [];
    const fresh = localOnly ? remote : await loadSnapshot(S.gh, BRANCH);
    S.snap = fresh; S.base = docFromSnap(fresh);
    await persist();
    return { ok: true, sha };
  } catch (e) {
    if (e.status === 422 && retry < 1) return pushToMain(retry + 1); // ref moved under us: re-check once
    return { ok: false, error: e.message };
  }
}

// Apply ops in this browser, then push them. Resolves false only when validation refused the ops.
async function commitNow(ops, files = {}, okMsg = 'Saved.') {
  if (!(await addOps(ops, files))) return false;
  S.warn = '';
  if (S.review?.hosted) { notice('Saved privately.'); return true; }
  if (local) { notice(S.review ? 'Saved to your local preview.' : 'Kept in this tab. Use Import to export your changes.'); return true; }
  saving(true);
  const r = await pushToMain();
  saving(false);
  if (r.ok) notice(okMsg);
  else if (r.conflicts) notice('Not saved yet: the files changed on GitHub since you loaded them. Open "unsaved" and pick a side for each field.', true);
  else if (r.blocked) notice('Not saved: ' + r.blocked.join('; '), true);
  else notice(`Not saved to GitHub: ${r.error} Your change is kept in this browser; open "unsaved" to retry.`, true);
  return true;
}

function viewUnsaved() {
  const doc = work();
  const entries = M.diff(S.base, doc, workCache.results.flatMap((r) => r.cascaded));
  const nfiles = Object.keys(S.files).length;
  const invalid = workCache.errorCount;
  $('#main').innerHTML = `
  <h2>unsaved</h2>
  <p>${entries.length + nfiles ? `<b>${h(M.summarize(entries, nfiles))}</b>` : 'No unsaved changes.'}</p>
  ${S.review?.hosted ? '<p class="dim">Private changes since your last publication. Publish reviews only changes to the public site.</p>' : S.review ? '<p class="dim">Saved locally. This compares your local review with the original site. Publishing is disabled.</p>' : local ? '<p class="dim">Local preview · Changes stay in this tab. Export a changeset from Import to keep them.</p>' : `<p class="dim">Publishing sends only reader-visible changes to <span class="acc2">${h(S.secret.owner)}/${h(S.secret.repo)}</span> branch <b class="acc" id="pub-target">${BRANCH}</b>. Only files under blawg/ are written.</p>`}
  ${S.dropped.length ? `<div class="errbox">${S.dropped.map((d) => h(d.why)).join('\n')} (these changes were dropped)</div>` : ''}
  <div class="diff" id="pub-diff">${renderDiff(entries, doc)}${Object.keys(S.files).map((p) => `<div class="e"><span class="sgn s-plus">+</span>file ${h(p)} <span class="dim">${Math.round(S.files[p].length * 0.75 / 1024)}KB</span></div>`).join('')}</div>
  ${S.conflicts.length ? `<div id="pub-conflicts"><h3>both sides changed these fields</h3><p class="dim">The files changed on GitHub since you loaded them. Everything else was re-applied on top. Pick a side for each:</p>${S.conflicts.map((c) => `
    <div class="conflict" data-key="${h(c.key)}"><b>${h(c.kind)} ${h(c.id)}</b> · ${h(c.field)}
      <label><input type="radio" name="cf-${h(c.key)}" value="mine" ${S.resolutions[c.key] === 'mine' ? 'checked' : ''}> mine: ${h(short(c.mine, 200))}</label>
      <label><input type="radio" name="cf-${h(c.key)}" value="theirs" ${S.resolutions[c.key] === 'theirs' ? 'checked' : ''}> theirs: ${h(short(c.theirs, 200))}</label></div>`).join('')}</div>` : ''}
  ${invalid ? `<div class="errbox">${invalid} unsaved change(s) no longer apply; discard and redo them.</div>` : ''}
  ${S.readOnly && !local ? '<div class="errbox">Read-only: GitHub is not reachable from this browser.</div>' : ''}
  <div class="row"><button class="primary" id="pub-go" ${(!entries.length && !nfiles) || S.readOnly || invalid ? 'disabled' : ''}>save now</button>
  <button class="ghost" id="pub-discard" ${entries.length + nfiles ? '' : 'disabled'}>discard all unsaved changes</button></div>
  <div id="pub-result">${S.lastCommit ? `<div class="okbox" id="pub-ok">Saved commit ${h(S.lastCommit.sha.slice(0, 7))} to ${BRANCH}.</div>` : ''}</div>`;
  for (const r of $$('#pub-conflicts input[type=radio]')) r.onchange = () => { S.resolutions[r.name.slice(3)] = r.value; };
  $('#pub-go').onclick = async () => {
    $('#pub-go').disabled = true; saving(true);
    const r = await pushToMain();
    saving(false); viewUnsaved();
    if (!r.ok) $('#pub-result').innerHTML = `<div class="errbox" id="pub-err">${h(r.conflicts ? 'The files changed on GitHub. Your other changes were re-applied; pick a side for each field above, then save again.' : r.blocked ? 'Not saved: ' + r.blocked.join('; ') : r.error)}</div>`;
  };
  if (S.review) { $('#pub-discard').hidden=true; $('#pub-go').hidden=true; if(S.review.hosted) compareWriting(); return; }
  $('#pub-discard').onclick = async () => {
    const a = await modal(`<h2>Discard all unsaved changes?</h2><p>${h(M.summarize(entries, nfiles))}</p>`, [{ label: 'cancel', value: 'no', cls: 'ghost' }, { label: 'discard', value: 'yes' }]);
    if (a !== 'yes') return;
    S.ops = []; S.files = {}; S.conflicts = []; S.resolutions = {}; S.dropped = [];
    await persist(); viewUnsaved();
  };
}

// ----- site: reader introductions, map groups and portfolio -----
function viewSite() {
  const doc = work();
  const passages = [
    ['intro', 's-intro', 'Blog introduction (Hi)'],
    ['tvIntro', 's-tv-intro', 'TV introduction shared by all artwork'],
    ['browseIntro', 's-browse-intro', 'Core Collections introduction']
  ];
  const rows = [...doc.groups].sort((a, b) => a.order - b.order).map((g) => ({ id: g.id, name: g.name, hidden: !!g.hidden, intro: g.intro || '', count: doc.pieces.filter((p) => p.group === g.id).length }));
  const gone = [];
  let feat = (doc.site.featured || []).filter((id) => M.piece(doc, id));
  $('#main').innerHTML = `
  <form id="site-form" autocomplete="off">
    <h2>Introductions</h2>
    <p class="dim">Use Markdown in each passage. Edit a single artwork’s caption in Art.</p>
    ${passages.map(([key, id, label]) => `<div class="bodybox site-copy">
      <label>${label}<textarea class="s-passage" id="${id}">${h(M.siteText(doc.site, key))}</textarea></label>
      <div><div class="dim">Preview</div><div class="preview" id="${id}-preview"></div></div>
    </div>`).join('')}
    <details id="s-map" ${S.mapOpen?'open':''}><summary>Optional map groups</summary>
    <p class="dim">Legacy group assignments are retained for the map. Hiding a group also hides its pieces.</p>
    <div id="s-groups"></div>
    <div class="row" style="margin-top:8px"><button type="button" class="alt" id="s-add">+ add group</button></div></details>
    <h2 style="margin-top:22px">featured on the portfolio</h2>
    <p class="dim" style="margin:0 0 10px">These pieces show in the portfolio’s Writing section, in this order. Only pieces shown on the site appear there.</p>
    <div id="s-feat"></div>
    <div class="row" style="margin-top:8px"><select id="s-feat-add" aria-label="add a piece to the portfolio"></select></div>
    <div class="row" style="margin-top:16px"><button type="button" class="alt" id="s-pic">insert images</button><button type="button" class="alt" id="s-tbl">insert table</button><span class="dim">into the intro box you last typed in</span></div>
    <div class="row" style="margin-top:16px"><button class="primary" type="submit" id="s-save">save</button><span class="dim">${local?'local preview only':'saves straight to the site'}</span></div>
  </form>`;
  $('#s-map').ontoggle = e => { S.mapOpen=e.target.open; };
  markdownTools($('.site-copy'), ...$$('.s-passage'));
  for (const [,id] of passages) previewPassage($('#' + id), $('#' + id + '-preview'));
  let lastBox = null;
  $('#site-form').addEventListener('focusin', (e) => { if (e.target.matches('.s-passage, .g-intro')) lastBox = e.target; });
  $('#s-pic').onclick = () => { const t = lastBox && document.contains(lastBox) ? lastBox : $('#s-intro'); insertImage(t); };
  $('#s-tbl').onclick = () => { const t = lastBox && document.contains(lastBox) ? lastBox : $('#s-intro'); insertTable(t); };
  const draw = () => {
    $('#s-groups').innerHTML = rows.map((r, i) => `
    <div class="grow-row" data-i="${i}">
      <span class="dim no">${String(i + 1).padStart(2, '0')}</span>
      <input class="g-name grow" value="${h(r.name)}" aria-label="category name">
      <button type="button" class="ghost g-up" ${i ? '' : 'disabled'} aria-label="move up">↑</button>
      <button type="button" class="ghost g-down" ${i < rows.length - 1 ? '' : 'disabled'} aria-label="move down">↓</button>
      <button type="button" class="sw g-vis ${r.hidden ? '' : 'on'}" aria-pressed="${!r.hidden}">${r.hidden ? 'hidden' : 'shown'}</button>
      <button type="button" class="g-del" ${r.count ? 'disabled' : ''} title="${r.count ? `move or delete its ${r.count} piece${r.count > 1 ? 's' : ''} first` : 'delete this category'}">delete${r.count ? ` (${r.count})` : ''}</button>
      <textarea class="g-intro" rows="3" aria-label="intro for this category" placeholder="intro for this category (Markdown). ==words== highlights, [words](https://…) links">${h(r.intro)}</textarea>
    </div>`).join('') || '<p class="dim">No categories.</p>';
    for (const el of $$('#s-groups .grow-row')) {
      const i = +el.dataset.i;
      $('.g-name', el).oninput = (e) => { rows[i].name = e.target.value; };
      $('.g-intro', el).oninput = (e) => { rows[i].intro = e.target.value; };
      takesImages($('.g-intro', el));
      $('.g-up', el).onclick = () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); };
      $('.g-down', el).onclick = () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); };
      $('.g-vis', el).onclick = () => { rows[i].hidden = !rows[i].hidden; draw(); };
      $('.g-del', el).onclick = () => { if (rows[i].id) gone.push(rows[i].id); rows.splice(i, 1); draw(); };
    }
  };
  draw();
  const drawFeat = () => {
    $('#s-feat').innerHTML = feat.map((id, i) => { const p = M.piece(doc, id); return `
    <div class="grow-row" data-i="${i}">
      <span class="dim no">${String(i + 1).padStart(2, '0')}</span>
      <span class="grow">${h(p.title || p.id)}${p.state === 'live' ? '' : ' <span class="dim">(hidden on the site, so not on the portfolio yet)</span>'}</span>
      <button type="button" class="ghost f-up" ${i ? '' : 'disabled'} aria-label="move up">↑</button>
      <button type="button" class="ghost f-down" ${i < feat.length - 1 ? '' : 'disabled'} aria-label="move down">↓</button>
      <button type="button" class="f-del">take off</button>
    </div>`; }).join('') || '<p class="dim">No pieces featured.</p>';
    for (const el of $$('#s-feat .grow-row')) {
      const i = +el.dataset.i;
      $('.f-up', el).onclick = () => { [feat[i - 1], feat[i]] = [feat[i], feat[i - 1]]; drawFeat(); };
      $('.f-down', el).onclick = () => { [feat[i + 1], feat[i]] = [feat[i], feat[i + 1]]; drawFeat(); };
      $('.f-del', el).onclick = () => { feat.splice(i, 1); drawFeat(); };
    }
    const rest = doc.pieces.filter((p) => !feat.includes(p.id)).sort((a, b) => (b.state === 'live') - (a.state === 'live') || (a.title || '').localeCompare(b.title || ''));
    $('#s-feat-add').innerHTML = '<option value="">+ add a piece…</option>' + rest.map((p) => `<option value="${h(p.id)}">${h(p.title || p.id)}${p.state === 'live' ? '' : ' (hidden)'}</option>`).join('');
  };
  drawFeat();
  $('#s-feat-add').onchange = (e) => { if (e.target.value) { feat.push(e.target.value); drawFeat(); } };
  $('#s-add').onclick = () => { rows.push({ id: null, name: '', hidden: false, intro: '', count: 0 }); draw(); const ins = $$('#s-groups .g-name'); ins[ins.length - 1].focus(); };
  $('#site-form').onsubmit = async (e) => {
    e.preventDefault();
    const ops = gone.map((id) => ({ op: 'delete', kind: 'group', id }));
    const taken = new Set(doc.groups.map((g) => g.id));
    rows.forEach((r, i) => {
      const g = r.id ? M.group(doc, r.id) : null;
      if (g) {
        const set = {};
        if (r.name.trim() !== g.name) set.name = r.name;
        if (r.hidden !== !!g.hidden) set.hidden = r.hidden;
        if (g.order !== i + 1) set.order = i + 1;
        if (r.intro.trim() !== (g.intro || '').trim()) set.intro = r.intro.trim();
        if (Object.keys(set).length) ops.push({ op: 'update', kind: 'group', id: g.id, set });
      } else {
        let id = M.slug(r.name), n = 2;
        while (taken.has(id)) id = `${M.slug(r.name)}-${n++}`;
        taken.add(id);
        ops.push({ op: 'create', kind: 'group', id, set: { name: r.name, order: i + 1, hidden: r.hidden, ...(r.intro.trim() ? { intro: r.intro.trim() } : {}) } });
      }
    });
    const set = {};
    for (const [key, id] of passages) {
      const value = $('#' + id).value;
      if (value !== M.siteText(doc.site, key)) set[key] = value;
    }
    if (Object.keys(set).length) ops.push({ op: 'update', kind: 'site', set });
    if (!M.eq(feat, (doc.site.featured || []).filter((id) => M.piece(doc, id)))) ops.push({ op: 'update', kind: 'site', set: { featured: feat } });
    if (!ops.length) return notice('No changes to save.');
    const tf = textFiles(...passages.map(([,id]) => $('#' + id).value), ...rows.map((r) => r.intro));
    if (tf.missing.length) return notice(`Not saved: the picture ${tf.missing.join(', ')} is not on the site and was not picked in this session. Insert it again.`, true);
    if (await commitNow(ops, tf.files, 'Saved the site settings.')) viewSite();
  };
}

// ----- settings -----
function viewSettings() {
  const s = S.secret;
  $('#main').innerHTML = `
  <div class="signin" style="margin-top:0">
    <h2>settings</h2>
    <p class="dim">${S.review?.hosted?'Private saves stay encrypted in this browser. Publish sends reviewed changes to':'Saves go to'} <span class="acc2">${h(s.owner)}/${h(s.repo)}</span>, branch <b class="acc">${BRANCH}</b>. The GitHub token is stored in this browser only, encrypted with your password.</p>
    <h2 style="margin-top:28px">operator</h2>
    <p class="dim">${S.review?.hosted?'Writing uses the private changeset operator. Model keys are unused in this mode.':'The operator tab sends your command and the blog text to the model you pick, using your own API key. Keys are stored in this browser only, encrypted with your password, and each is sent only to its own provider.'}</p>
    ${Object.entries(O.PROVIDERS).map(([id, p]) => `<label>${h(p.name)} API key<input type="password" id="s-ai-key-${id}" autocomplete="off" spellcheck="false" placeholder="${S.ai?.keys?.[id] ? 'a key is saved; paste a new one to replace it' : h(p.hint)}"></label>`).join('')}
    <label>model<select id="s-ai-model">${O.MODELS.map((m) => `<option value="${m.id}" ${m.id === aiModel() ? 'selected' : ''}>${h(m.name)}: ${h(m.note)}</option>`).join('')}<option value="" ${O.MODELS.some((m) => m.id === aiModel()) ? '' : 'selected'}>another model (type its id below)</option></select></label>
    <label>model id, if it is not in the list<input type="text" id="s-ai-custom" autocomplete="off" spellcheck="false" placeholder="e.g. gpt-6.3-astra" value="${O.MODELS.some((m) => m.id === aiModel()) ? '' : h(aiModel())}"></label>
    <div class="row"><button type="button" class="primary" id="s-ai-save">save</button><button type="button" class="ghost" id="s-ai-forget" ${aiHasKey() ? '' : 'disabled'}>forget the keys</button></div>
    <h2 style="margin-top:28px">this browser</h2>
    <div class="row"><button type="button" class="ghost" id="s-signout">sign out</button><button type="button" id="s-forget">reset this browser</button></div>
  </div>`;
  $('#s-signout').onclick = () => signOut();
  $('#s-forget').onclick = forgetDevice;
  $('#s-ai-save').onclick = async () => {
    const keys = { ...(S.ai?.keys || {}) };
    for (const id of Object.keys(O.PROVIDERS)) { const k = $(`#s-ai-key-${id}`).value.trim(); if (k) keys[id] = k; }
    const model = $('#s-ai-model').value || $('#s-ai-custom').value.trim();
    if (!model) { notice('Pick a model, or type a model id.', true); return; }
    const p = O.providerOf(model);
    if (!keys[p]) { notice(`That model needs an ${O.PROVIDERS[p].name} API key. Paste one first.`, true); return; }
    await writeAi({ keys, model });
    viewSettings(); notice('Operator settings saved in this browser.');
  };
  $('#s-ai-forget').onclick = async () => { await writeAi(null); viewSettings(); notice('The API keys are forgotten.'); };
}

// ----- operator: type a change, see the diff, save -----
const AI_KEY = 'blawg.editor.operator';
async function readAi() {
  try { const env = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); S.ai = env && S.key ? await C.decryptJSON(S.key, env.iv, env.ct) : null; }
  catch (e) { S.ai = null; }
  if (S.ai && S.ai.key && !S.ai.keys) S.ai = { keys: { anthropic: S.ai.key }, model: S.ai.model };   // saved before OpenAI keys existed
}
const aiModel = () => S.ai?.model || O.DEFAULT_MODEL;
const aiHasKey = () => Object.values(S.ai?.keys || {}).some(Boolean);
const aiReady = () => !!S.ai?.keys?.[O.providerOf(aiModel())];
async function writeAi(ai) {
  S.ai = ai;
  if (!ai) { localStorage.removeItem(AI_KEY); return; }
  const { iv, ct } = await C.encryptJSON(S.key, ai);
  localStorage.setItem(AI_KEY, JSON.stringify({ v: 1, iv, ct }));
}
function newOp() { return { session: null, commands: [], attached: [], files: {}, running: false, steps: [], reply: '', error: '', saved: null, draft: '' }; }

// one changed text, word by word: removed words struck through, added words marked, added words that are not his in red
function renderReview(r) {
  const seg = (g) => (g.t === '=' ? h(g.s) : g.t === '-' ? `<del>${h(g.s)}</del>` : `<ins class="${g.foreign ? 'foreign' : ''}">${h(g.s)}</ins>`);
  // long unchanged stretches are folded so the changes are easy to find
  const fold = (g, i, all) => {
    if (g.t !== '=' || g.s.length < 420) return seg(g);
    const head = i ? h(g.s.slice(0, 180)) : '', tail = i < all.length - 1 ? h(g.s.slice(-180)) : '';
    return `${head}<span class="fold"> … </span>${tail}`;
  };
  return `<div class="rv" data-kind="${r.kind}" data-id="${h(r.id)}" data-field="${r.field}"><div class="rv-h">${r.sign === '+' ? 'new ' : ''}${r.kind === 'site' ? h(r.label || r.id) : `${r.kind} <b>${h(r.label || r.id)}</b>`} · ${h(r.field)}${r.foreign.length ? ` <span class="err">${r.foreign.length} added passage${r.foreign.length > 1 ? 's' : ''} not in your words</span>` : ''}</div><div class="rv-t">${r.segs.map(fold).join('')}</div></div>`;
}

async function undoSave(sha, previous) {
  // puts main back to the commit before `sha`, as a new commit; refuses when anything was saved after it
  const head = await S.gh.getRef(BRANCH);
  if (head !== sha) throw new Error('Something else was saved after that change, so it cannot be undone in one step.');
  const c = await S.gh.getCommit(sha), parent = await S.gh.getCommit(c.parents[0].sha);
  const undo = await S.gh.createCommit(`blawg editor: undo ${sha.slice(0, 7)}`, parent.tree.sha, [sha]);
  await S.gh.updateRef(BRANCH, undo);
  await writeDevice(previous);
  const fresh = await loadSnapshot(S.gh, BRANCH);
  S.snap = fresh; S.base = docFromSnap(fresh); S.lastCommit = { sha: undo, branch: BRANCH };
  invalidate();
}

function showLocalChanges(cs,out) {
  const doc=work(), revision=S.review.revision;
  const preview=reviewCommands(S.review.plan,doc,cs,S.files);
  const diff=M.diff(doc,preview.doc);
  out.innerHTML=`<h3>Review before saving</h3>
    ${preview.notes.map(n=>`<div class="op" style="overflow-wrap:anywhere">${h(n)}</div>`).join('')}
    <div class="diff">${renderDiff(diff,preview.doc)}</div>
    <div class="row"><button class="primary" id="i-accept">Save locally</button><button class="ghost" id="i-discard">Discard</button></div>`;
  $('#i-accept').onclick=async()=>{
    if(S.review.revision!==revision)return notice('Recheck the batch against the current revision.',true);
    if(await addOps(preview.ops,preview.files,preview.plan)){
      notice('Saved locally.');go(preview.notes.length?'inventory':'unsaved');
    }
  };
  $('#i-discard').onclick=()=>{out.innerHTML='';};
}
function localOperator() {
  const plan=S.review.plan;
  const selected=S.library?.id||'', doc=work();
  const piece=selected.startsWith('piece:')&&M.piece(doc,selected.slice(6));
  const entry=selected.startsWith('entry:')&&M.investigation(doc,selected.slice(6));
  const r=piece||entry||[...plan.decisions,...plan.companions].find(x=>x.id===selected)||plan.decisions[0];
  const kind=piece?'piece':entry?'investigation':'inventory';
  const set=kind==='inventory'?{addTags:['Example']}:{tags:M.normalizeTags([...(r.tags||[]),'Example'])};
  const example={changeset:1,ops:[{op:'update',kind,id:r.id,set}]};
  $('#main').innerHTML=`<h2>Local Operator</h2>
    <p>Review changes to your private inventory, entries, pieces, artwork or site. No model is connected.</p>
    <p class="dim">Selected in Writing · ${h(r.id)} · ${h(r.title)}</p>
    <label>Changeset<textarea id="o-cmd" rows="12" spellcheck="false"></textarea></label>
    <div class="row"><button class="primary" id="o-run">Review changes</button><button class="ghost" id="o-example">Load example for this item</button></div>
    <div id="o-review"></div>
    <details><summary>Commands</summary>
    <p>Use the selected ID above. Put inventory updates first, followed by ordinary editor operations. Import accepts the same JSON.</p>
    <p>Use addTags or addFormats for lists, append for new paragraphs, and linkPiece for an existing piece ID. For Entries, set preview to Hidden, Open question (title only), Preview only or Full entry. Use excerpt for the preview text.</p>
    <p>Update <code>kind: site</code> with <code>tvIntro</code> or <code>browseIntro</code> in <code>set</code>. To edit one caption, update <code>kind: art</code> with its library ID and <code>caption</code> in <code>set</code>.</p>
    ${r.entryId?`<p>Reader ID · ${h(r.entryId)}</p><pre class="out">${h(JSON.stringify({changeset:1,ops:[{op:'promote',kind:'investigation',id:r.entryId,set:{kind:'essay',keep:2}}]},null,2))}</pre>`:''}
    </details>`;
  const input=$('#o-cmd'), out=$('#o-review');
  input.placeholder=JSON.stringify(example,null,2);input.value=S.operatorText||'';
  input.oninput=()=>{S.operatorText=input.value;out.innerHTML='';};
  $('#o-example').onclick=()=>{input.value=input.placeholder;input.oninput();};
  $('#o-run').onclick=()=>{
    try { showLocalChanges(JSON.parse(input.value),out); }
    catch(e){out.innerHTML='<p class="errbox">'+h(e.message)+'</p>';}
  };
}
function viewOperator() {
  if(S.review)return localOperator();
  if (!S.op) S.op = newOp();
  const op = S.op, ses = op.session;
  const before = work();
  const entries = ses ? M.diff(before, ses.doc) : [];
  const rv = ses ? O.review(before, ses.doc, op.commands) : [];
  const nForeign = rv.reduce((n, r) => n + r.foreign.length, 0);
  const newFiles = ses ? op.attached.filter((p) => M.docTextImages(ses.doc, true).includes(p) || ses.doc.pieces.some((x) => x.img === p)) : [];
  const has = entries.length > 0;
  const textKeys = new Set(rv.map((r) => `${r.kind}:${r.id}:${r.field}`));
  // the structural lines of the diff: text fields are shown word by word below instead
  const struct = entries.map((e) => ({ ...e, fields: e.fields.filter((f) => !textKeys.has(`${e.kind}:${e.id}:${f.f}`)) })).filter((e) => e.sign !== '~' || e.fields.length);
  $('#main').innerHTML = `
  <h2>operator</h2>
  <p class="dim">Say what to change. It does exactly that and shows you the result before anything is saved. It moves, cuts, pastes, relinks and places pictures; it does not write for you.</p>
  <details><summary>Entry commands</summary><p>Move Poker Philosophy to Ideas &amp; Arguments, plan a video essay and link PokerAIO.</p><p>Make an independent essay from the rest of this entry. Keep the first two paragraphs here.</p></details>
  ${local ? '<p class="dim">Models are disconnected in this local preview. Use Import to try changesets.</p>' : aiReady() ? `<p class="dim" id="o-model">Using ${h((O.MODELS.find((m) => m.id === aiModel()) || { name: aiModel() }).name)}. Change it in settings.</p>` : `<div class="errbox" id="o-nokey">No ${h(O.PROVIDERS[O.providerOf(aiModel())].name)} API key yet. Add an Anthropic or OpenAI key in <u id="o-tosettings" style="cursor:pointer">settings</u>.</div>`}
  <label>${ses ? 'follow-up (same change)' : 'command'}<textarea id="o-cmd" rows="${ses ? 3 : 5}" placeholder="${ses ? 'e.g. not that paragraph, the one after it' : 'e.g. in Abstraction, move the last paragraph to the top and link “tools” to Think About the Tool'}">${h(op.draft)}</textarea></label>
  <div class="row"><button class="primary" id="o-run" ${op.running || !aiReady() ? 'disabled' : ''}>${op.running ? 'working…' : ses ? 'send' : 'do it'}</button>
    <button class="alt" id="o-img" ${op.running ? 'disabled' : ''}>attach pictures</button>
    ${ses || op.attached.length ? `<button class="ghost" id="o-reset" ${op.running ? 'disabled' : ''}>${has ? 'discard and start over' : 'start over'}</button>` : ''}
    <span class="dim" id="o-att">${op.attached.map((p) => h(p.slice(6))).join(', ')}</span></div>
  <div id="o-steps" class="ops">${op.steps.map((x) => `<div class="op">· ${h(x)}</div>`).join('')}</div>
  ${op.error ? `<div class="errbox" id="o-error">${h(op.error)}</div>` : ''}
  ${op.reply ? `<div class="okbox" id="o-reply">${h(op.reply)}</div>` : ''}
  ${has ? `
    <h3 style="margin-top:14px">what changes <span class="dim">${h(M.summarize(entries, newFiles.length))}</span></h3>
    ${nForeign ? `<div class="errbox" id="o-foreign">${nForeign} added passage${nForeign > 1 ? 's are' : ' is'} not in your command or anywhere on the site (marked in red). Check before saving.</div>` : ''}
    ${struct.length || newFiles.length ? `<div class="diff" id="o-diff">${renderDiff(struct, ses.doc)}${newFiles.map((p) => `<div class="e"><span class="sgn s-plus">+</span>file ${h(p)}</div>`).join('')}</div>` : ''}
    <div id="o-review">${rv.map(renderReview).join('')}</div>
    <div class="row"><button class="primary" id="o-save" ${op.running || S.readOnly ? 'disabled' : ''}>apply and save</button>
      <button class="alt" id="o-keep" ${op.running ? 'disabled' : ''}>keep as unsaved</button></div>` : ''}
  ${op.saved ? `<div class="okbox" id="o-saved">Saved${op.saved.sha ? ` as commit ${h(op.saved.sha.slice(0, 7))}` : ''}. ${op.saved.sha && !op.saved.undone ? '<button class="ghost" id="o-undo">undo that save</button>' : op.saved.undone ? 'Undone.' : ''}</div>` : ''}`;
  const cmd = $('#o-cmd');
  cmd.oninput = () => { op.draft = cmd.value; };
  if ($('#o-tosettings')) $('#o-tosettings').onclick = () => go('settings');
  const attach = async (fileList) => {
    const failed = [];
    for (const file of [...fileList]) {
      try {
        const img = await prepareImage(file);
        let path = uniqueFile('blawg/img/', imageName(file.name && !/^image\.(png|jpe?g)$/i.test(file.name) ? file.name : 'picture', img.mime));
        while (op.files[path]) path = path.replace(/(\.[a-z]+)$/, '-2$1');
        op.files[path] = C.b64(img.bytes); op.attached.push(path);
      } catch (err) { failed.push(`${file.name || 'a picture'}: ${err.message}`); }
    }
    if (failed.length) notice(failed.join(' · '), true);
    viewOperator();
  };
  $('#o-img').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.jpg,.jpeg,.png,image/jpeg,image/png'; inp.onchange = () => attach(inp.files); inp.click(); };
  cmd.addEventListener('paste', (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])].filter((x) => /^image\//.test(x.type)); if (f.length) { e.preventDefault(); attach(f); } });
  cmd.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  cmd.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files; if (f && f.length) { e.preventDefault(); attach(f); } });
  if ($('#o-reset')) $('#o-reset').onclick = () => { S.op = newOp(); viewOperator(); };
  $('#o-run').onclick = async () => {
    const text = cmd.value.trim();
    if (!text) { notice('Type what to change first.', true); return; }
    if (!op.session) op.session = O.createSession(work(), { ...S.device?.files, ...S.files, ...op.files });
    else Object.assign(op.session.files, op.files);
    op.running = true; op.error = ''; op.reply = ''; op.saved = null; op.steps = []; op.draft = ''; op.commands.push(text);
    viewOperator();
    try {
      const r = await O.runCommand(op.session, text, { keys: S.ai.keys, model: aiModel(), attached: op.attached,
        onStep: (line) => { op.steps.push(line); const el = $('#o-steps'); if (el && S.view === 'operator') el.insertAdjacentHTML('beforeend', `<div class="op">· ${h(line)}</div>`); } });
      op.reply = r.reply || (r.changed ? 'Done.' : 'Nothing was changed.');
    } catch (e) { op.error = e instanceof O.OperatorError ? e.message : `The operator stopped: ${e.message}`; }
    op.running = false;
    if (S.view === 'operator') viewOperator();
  };
  const take = () => {
    const files = {};
    for (const p of newFiles) if (op.files[p]) files[p] = op.files[p];
    return { ops: ses.ops, files };
  };
  if ($('#o-keep')) $('#o-keep').onclick = async () => {
    const t = take();
    if (await addOps(t.ops, t.files)) { S.op = newOp(); notice('Added to your unsaved changes.'); go('unsaved'); }
  };
  if ($('#o-save')) $('#o-save').onclick = async () => {
    const t = take(), previous = S.device;
    $('#o-save').disabled = true;
    if (!(await addOps(t.ops, t.files))) return;
    saving(true); const r = await pushToMain(); saving(false);
    if (r.ok) { S.op = newOp(); S.op.saved = { sha: r.sha, previous }; viewOperator(); }
    else { S.op = newOp(); go('unsaved'); notice(r.conflicts ? 'Not saved yet: the files changed on GitHub since you loaded them. Pick a side for each field below.' : r.blocked ? 'Not saved: ' + r.blocked.join('; ') : `Not saved to GitHub: ${r.error} The change is kept here as unsaved.`, true); }
  };
  if ($('#o-undo')) $('#o-undo').onclick = async () => {
    $('#o-undo').disabled = true;
    try { await undoSave(op.saved.sha, op.saved.previous); op.saved.undone = true; viewOperator(); notice('Undone. The blog is back to how it was before that save.'); }
    catch (e) { viewOperator(); notice('Not undone: ' + e.message, true); }
  };
}

// ---------- boot ----------
for (const b of $$('#tabs button')) b.onclick = () => { notice(''); go(b.dataset.view); };
$('#writing-publish').onclick = publishWriting;
$('#sign-out').onclick = () => { if (!S.beforeGo || S.beforeGo()) signOut(); };
window.addEventListener('beforeunload', e => {
  if (S.saving || S.invDirty?.()) { e.preventDefault(); e.returnValue=''; }
});
if (location.hash === '#investigations') S.view = 'investigations';
if (location.hash === '#operator') S.view = 'operator';   // the reader's edit mode links straight to the operator
async function openLocal() {
  S.readOnly = true; S.source = 'Local preview · GitHub off';
  if (document.querySelector('meta[name=blawg-review]')) {
    const {snap, plan, ops, files, key, revision, warnings}=await reviewRequest();
    S.review={plan,key,revision}; S.snap=snap; S.base=docFromSnap(snap);
    S.ops=ops; S.files=files;
    S.source='GitHub off';
    S.view=['operator','site','import','inventory'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inventory';
    const tab=$('#tabs [data-view="inventory"]');
    tab.hidden=false;tab.textContent='Writing';
    $('#tabs [data-view="pieces"]').hidden=true;
    $('#tabs [data-view="investigations"]').hidden=true;
    $('#tabs [data-view="unsaved"]').firstChild.nodeValue='compare';
    $('#pending-count').hidden=true;
    $('#review-site').hidden=false;
    if (warnings.length) notice(warnings.join('\n'),true);
  } else {
  S.snap = await loadSameOrigin(); S.base = docFromSnap(S.snap);
  try {
    const pending = JSON.parse(sessionStorage.getItem(localKey) || '{}');
    S.ops = pending.ops || []; S.files = pending.files || {};
  } catch { /* temporary browser */ }
  }
  $('#sign-out').hidden = true;
  $('#tabs [data-view="settings"]').hidden = true;
  $('#top').hidden = false; go(S.view);
}
if (local) openLocal().catch(e => notice(e.message,true));
else showSignIn('', true);

// test hook (no secrets exposed): lets tests read derived state
window.__blawgEditor = { model: M, work: () => work(), pendingOps: () => S.ops.length };
