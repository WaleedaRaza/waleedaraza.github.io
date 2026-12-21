// Playwright tests for blawg/edit.html against a mocked GitHub. Fake data only.
// Usage: BLAWG_BASE=http://127.0.0.1:8790 node tests/editor/editor.test.js [filter]
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const { MockRepo } = require('./mockgh');

const BASE = process.env.BLAWG_BASE || 'http://127.0.0.1:8790';
const FIX = path.join(__dirname, 'fixtures', 'repo');
const TOKEN = 'github_pat_TESTONLY0000000000aaaaaaaaaaZZ';
const PASS = 'test-password-123';
const HIDDEN_TITLE = 'Test hidden zebra quokka';
const HIDDEN_BODY = 'Fake hidden body sentence that is saved as a plain file and not shown on the site.';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

async function open(browser, repo, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...opts.ctx });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('   [pageerror]', e.message));
  if (repo) await page.route('https://api.github.com/**', (r) => repo.handle(r));
  else await page.route('https://api.github.com/**', (r) => r.abort());
  await page.goto(`${BASE}/blawg/edit.html`);
  return { ctx, page };
}
async function firstRun(page, { pass = PASS, token = TOKEN } = {}) {
  await page.fill('#si-pass', pass);
  await page.fill('#si-pass2', pass);
  await page.fill('#si-token', token);
  await page.fill('#si-owner', 'test-owner');
  await page.fill('#si-repo', 'test-repo');
  await page.click('#si-go');
  await page.waitForSelector('#top:not([hidden])', { timeout: 20000 });
}
async function signIn(page, pass = PASS) {
  await page.fill('#si-pass', pass);
  await page.click('#si-go');
}
async function tab(page, v) { await page.click(`#tabs button[data-view="${v}"]`); }
async function selectPiece(page, id) { await tab(page, 'pieces'); await page.click(`#p-list .item[data-id="${id}"]`); }
// run an action that ends in a notice, and return the notice text
async function noticeAfter(page, action) {
  await page.evaluate(() => { const n = document.querySelector('#notice'); n.textContent = ''; n.hidden = true; });
  await action();
  await page.waitForFunction(() => !document.querySelector('#notice').hidden && document.querySelector('#notice').textContent !== '', null, { timeout: 20000 });
  return page.textContent('#notice');
}
async function newPiece(page, { title, desc = '', shown = false, body = '', group = 'alpha', type = 'Note' }) {
  await tab(page, 'pieces');
  await page.click('#p-new');
  await page.fill('#f-title', title);
  await page.fill('#f-desc', desc);
  await page.selectOption('#f-type', type);
  await page.selectOption('#f-group', group);
  if (shown) await page.check('#f-shown');
  await page.fill('#f-body', body);
  return noticeAfter(page, () => page.click('#f-save'));
}
async function pasteImport(page, obj) {
  await tab(page, 'import');
  await page.fill('#i-text', typeof obj === 'string' ? obj : JSON.stringify(obj));
  await page.click('#i-check');
}
// write a commit's tree to a temp dir and run the repo check on it
function checkTree(repo, head) {
  const os = require('os'), fs = require('fs'), { execFileSync } = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blawg-tree-'));
  for (const [p, sha] of Object.entries(repo.flat(head))) { fs.mkdirSync(path.join(dir, path.dirname(p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), repo.blobs.get(sha)); }
  try { execFileSync('python3', [path.join(__dirname, '..', '..', 'tools', 'blawg', 'check_public.py'), '--root', dir], { env: { ...process.env, BLAWG_PRIVATE_DIR: path.join(dir, 'none') }, stdio: 'pipe' }); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const allStorage = (page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));

// ---------------------------------------------------------------- unit level (in the browser)
test('crypto round trip, wrong password fails, iterations, salts', async (browser) => {
  const { ctx, page } = await open(browser, null);
  const r = await page.evaluate(async () => {
    const C = await import('/blawg/editor/crypto.js');
    const out = {};
    const { env } = await C.createVault('blawg', 'pw-one-long', { token: 'github_pat_x', n: 1 });
    out.iter = env.iter; out.hasToken = JSON.stringify(env).includes('github_pat_x');
    out.ok = (await C.openVault(env, 'blawg', 'pw-one-long')).secret.token;
    try { await C.openVault(env, 'blawg', 'wrong-pass'); out.wrongPass = 'opened'; } catch (e) { out.wrongPass = e.message; }
    const e2 = (await C.createVault('blawg', 'pw-one-long', { a: 1 })).env;
    out.saltsDiffer = env.salt !== e2.salt;
    out.noDrafts = !('draftsKey' in C) && !('sealDrafts' in C);
    try { await C.deriveKey('x', new Uint8Array(16), 1000); out.lowIter = 'allowed'; } catch (e) { out.lowIter = 'refused'; }
    return out;
  });
  await ctx.close();
  assert.strictEqual(r.iter, 310000);
  assert.strictEqual(r.hasToken, false);
  assert.strictEqual(r.ok, 'github_pat_x');
  assert.match(r.wrongPass, /Wrong password/);
  assert.ok(r.saltsDiffer);
  assert.ok(r.noDrafts);
  assert.strictEqual(r.lowIter, 'refused');
});

test('model: path guard, repo rules, rebase, markdown escaping', async (browser) => {
  const { ctx, page } = await open(browser, null);
  const r = await page.evaluate(async () => {
    const M = await import('/blawg/editor/model.js');
    const G = await import('/blawg/editor/github.js');
    const { renderMarkdown } = await import('/blawg/editor/markdown.js');
    const out = {};
    for (const p of ['index.html', 'blawg/../index.html', '/blawg/x.json', 'assets/ascii/a.js']) {
      try { G.assertBlawgPath(p); out[p] = 'allowed'; } catch (e) { out[p] = 'refused'; }
    }
    G.assertBlawgPath('blawg/data/pieces.json');
    const files = { 'blawg/data/pieces.json': JSON.stringify([{ id: 'test-secret-x', title: 'Test secret x', state: 'draft', body: false }]), 'blawg/data/connections.json': '[{"id":"lk-9","ends":["a","b"],"state":"draft"}]', 'blawg/img/Bad Name.webp': { bytes: 10 }, 'blawg/pieces/test-secret-x.md': 'x' };
    out.priv = M.privacyCheck(files);
    const base = M.emptyDoc();
    base.pieces.push({ ...M.newPiece('p1'), title: 'P1', desc: 'base', state: 'live' });
    const theirs = M.clone(base); theirs.pieces[0].desc = 'theirs'; theirs.pieces[0].title = 'P1 renamed';
    const ops = [{ op: 'update', kind: 'piece', id: 'p1', set: { desc: 'mine', type: 'Note' } }];
    out.rb = M.rebase(base, theirs, ops);
    out.rb2 = M.rebase(base, theirs, ops, { '0:desc': 'theirs' });
    out.md = renderMarkdown('# Hi\n\n<script>alert(1)</script> **b** [x](javascript:alert(1)) [y](piece:other-one)');
    return out;
  });
  await ctx.close();
  assert.strictEqual(r['index.html'], 'refused');
  assert.strictEqual(r['blawg/../index.html'], 'refused');
  assert.strictEqual(r['/blawg/x.json'], 'refused');
  assert.strictEqual(r['assets/ascii/a.js'], 'refused');
  const p = r.priv.join('\n');
  for (const re of [/not plain/, /webp/, /has body:false/, /does not exist/]) assert.match(p, re);
  assert.doesNotMatch(p, /draft/);
  assert.strictEqual(r.rb.conflicts.length, 1);
  assert.strictEqual(r.rb.conflicts[0].field, 'desc');
  assert.deepStrictEqual(r.rb2.ops[0].set, { type: 'Note' });
  assert.ok(!r.md.includes('<script>'));
  assert.ok(!r.md.includes('javascript:'));
  assert.match(r.md, /<a class="plink" title="links to other-one">y<\/a>/);
});

// ---------------------------------------------------------------- sign in
test('first run stores only ciphertext; wrong password fails; forgot password resets the browser', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  assert.strictEqual(await page.$('#si-user'), null, 'there is still a username field');
  await firstRun(page);
  assert.ok(await page.isVisible('#p-list .item[data-id="test-piece-a"]'));
  const st = await allStorage(page);
  assert.ok(!st.includes(TOKEN), 'plaintext token in localStorage');
  assert.ok(!st.includes('TESTONLY'), 'token fragment in localStorage');
  assert.ok(!st.includes(PASS));
  const vault = JSON.parse(await page.evaluate(() => localStorage.getItem('blawg.editor.vault')));
  assert.strictEqual(vault.kdf, 'PBKDF2-SHA256'); assert.ok(vault.iter >= 310000); assert.ok(vault.salt && vault.iv && vault.ct);
  await page.click('#sign-out');
  await page.waitForSelector('#signin-form');
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.work().pieces.length), 0, 'doc not wiped on sign-out');
  await signIn(page, 'not-the-password');
  await page.waitForFunction(() => /Wrong password/.test(document.querySelector('#si-msg').textContent) && !document.querySelector('#si-go').disabled);
  assert.ok(!(await page.isVisible('#top')));
  await signIn(page);
  await page.waitForSelector('#top:not([hidden])');
  await page.click('#sign-out');
  await page.click('#forget');
  await page.click('#modal-buttons button[data-answer="yes"]');
  await page.waitForSelector('#si-pass2'); // first-run form again
  assert.strictEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('blawg.')).length), 0);
  // five characters is refused, six is enough
  await page.fill('#si-pass', 'abc12'); await page.fill('#si-pass2', 'abc12'); await page.fill('#si-token', TOKEN);
  await page.click('#si-go');
  await page.waitForFunction(() => /at least 6/.test(document.querySelector('#si-msg').textContent));
  await firstRun(page, { pass: 'abc123' });
  await ctx.close();
});

test('bad token is refused by GitHub and nothing is stored', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await page.fill('#si-pass', PASS); await page.fill('#si-pass2', PASS);
  await page.fill('#si-token', 'github_pat_WRONG000000000000000000000000'); await page.fill('#si-owner', 'test-owner'); await page.fill('#si-repo', 'test-repo');
  await page.click('#si-go');
  await page.waitForFunction(() => /refused/.test(document.querySelector('#si-msg').textContent));
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('blawg.editor.vault')), null);
  await ctx.close();
});

// ---------------------------------------------------------------- pieces, show/hide, links, site
test('piece CRUD saves straight to main; hidden text is a plain file', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const start = repo.head('main');
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  assert.match(await newPiece(page, { title: HIDDEN_TITLE, desc: 'fake desc', body: '# Heading\n\n' + HIDDEN_BODY }), /Saved/);
  await page.waitForSelector('#p-list .item[data-id="test-hidden-zebra-quokka"]');
  assert.match(await page.innerHTML('#f-preview'), /<h1>Heading<\/h1>/);
  assert.strictEqual(repo.commitsAfter('main', start).length, 1);
  const made = JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).at(-1);
  assert.deepStrictEqual([made.id, made.state, made.body], ['test-hidden-zebra-quokka', 'draft', true]);
  assert.ok(repo.readText('main', 'blawg/pieces/test-hidden-zebra-quokka.md').includes(HIDDEN_BODY));
  assert.ok(repo.changedPaths(repo.head('main')).every((p) => p.startsWith('blawg/')));
  // update
  await selectPiece(page, 'test-piece-b');
  await page.fill('#f-desc', 'Edited fake desc B.');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((x) => x.id === 'test-piece-b').desc, 'Edited fake desc B.');
  // duplicate title is refused and nothing is committed
  const before = repo.head('main');
  await selectPiece(page, 'test-piece-c');
  await page.fill('#f-title', 'Test piece A');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /duplicate title/);
  assert.strictEqual(repo.head('main'), before);
  // nothing is left unsaved; a reload shows the same
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('blawg.editor.pending')), null);
  await page.reload(); await signIn(page); await page.waitForSelector('#top:not([hidden])');
  await page.waitForSelector('#p-list .item[data-id="test-hidden-zebra-quokka"]');
  // delete names its connections
  await selectPiece(page, 'test-piece-a');
  await page.click('#f-delete');
  await page.waitForSelector('#modal:not([hidden])');
  assert.match(await page.textContent('#del-conns'), /lk-001.*Test piece A.*Test piece B/);
  assert.match(await noticeAfter(page, () => page.click('#modal-buttons button[data-answer="yes"]')), /Deleted/);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/connections.json')), []);
  assert.strictEqual(repo.readText('main', 'blawg/pieces/test-piece-a.md'), null);
  await ctx.close();
});

test('show/hide switch and the list filter', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  const state = (id) => JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((x) => x.id === id).state;
  assert.strictEqual(await page.textContent('#p-list .vis[data-id="test-piece-c"]'), 'hidden');
  assert.match(await noticeAfter(page, () => page.click('#p-list .vis[data-id="test-piece-c"]')), /Shown/);
  assert.strictEqual(state('test-piece-c'), 'live');
  assert.match(await noticeAfter(page, () => page.click('#p-list .vis[data-id="test-piece-a"]')), /Hidden/);
  assert.strictEqual(state('test-piece-a'), 'draft');
  assert.ok(repo.readText('main', 'blawg/pieces/test-piece-a.md'), 'hiding a piece deleted its text');
  await page.click('#p-filter button[data-f="hidden"]');
  await page.waitForFunction(() => document.querySelectorAll('#p-list .item').length === 1);
  assert.deepStrictEqual(await page.$$eval('#p-list .item', (els) => els.map((e) => e.dataset.id)), ['test-piece-a']);
  await page.click('#p-filter button[data-f="shown"]');
  await page.waitForFunction(() => document.querySelectorAll('#p-list .item').length === 2);
  assert.deepStrictEqual(await page.$$eval('#p-list .item', (els) => els.map((e) => e.dataset.id)), ['test-piece-b', 'test-piece-c']);
  checkTree(repo, repo.head('main'));
  await ctx.close();
});

test('featured on the portfolio: the star and the site tab list write featured.json', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  const featured = () => JSON.parse(repo.readText('main', 'blawg/data/featured.json')).pieces;
  assert.strictEqual(await page.textContent('#p-list .star[data-id="test-piece-b"]'), '☆');
  assert.match(await noticeAfter(page, () => page.click('#p-list .star[data-id="test-piece-b"]')), /Featured on the portfolio/);
  assert.deepStrictEqual(featured(), ['test-piece-b']);
  assert.match(await noticeAfter(page, () => page.click('#p-list .star[data-id="test-piece-a"]')), /Featured on the portfolio/);
  assert.deepStrictEqual(featured(), ['test-piece-b', 'test-piece-a']);
  assert.strictEqual(await page.textContent('#p-list .star[data-id="test-piece-a"]'), '★');
  await page.click('#tabs button[data-view="site"]');
  await page.waitForSelector('#s-feat .grow-row');
  await page.click('#s-feat .grow-row:nth-child(1) .f-down');
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.deepStrictEqual(featured(), ['test-piece-a', 'test-piece-b']);
  await page.click('#s-feat .grow-row:nth-child(1) .f-del');
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.deepStrictEqual(featured(), ['test-piece-b']);
  await page.click('#tabs button[data-view="pieces"]');
  assert.match(await noticeAfter(page, () => page.click('#p-list .star[data-id="test-piece-b"]')), /Off the portfolio/);
  assert.deepStrictEqual(featured(), []);
  checkTree(repo, repo.head('main'));
  await ctx.close();
});

test('link to piece: the selection becomes a link and one connection is made', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await selectPiece(page, 'test-piece-a');
  assert.ok(await page.isDisabled('#f-link'));
  await page.fill('#f-body', 'Fake new text about an idea here.');
  await page.evaluate(() => { const b = document.querySelector('#f-body'); const at = b.value.indexOf('an idea'); b.focus(); b.setSelectionRange(at, at + 'an idea'.length); b.dispatchEvent(new Event('select')); });
  assert.strictEqual(await page.isDisabled('#f-link'), false);
  await page.click('#f-link');
  await page.fill('#lp-q', 'piece c');
  await page.click('#lp-list .item[data-id="test-piece-c"]');
  assert.strictEqual(await page.inputValue('#f-body'), 'Fake new text about [an idea](piece:test-piece-c) here.');
  assert.match(await page.innerHTML('#f-preview'), /<a class="plink"[^>]*>an idea<\/a>/);
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  const conns = JSON.parse(repo.readText('main', 'blawg/data/connections.json'));
  assert.deepStrictEqual(conns.map((c) => [c.id, c.ends.join('+'), c.state, JSON.stringify(c.quotes || {})]),
    [['lk-001', 'test-piece-a+test-piece-b', 'live', '{}'], ['lk-002', 'test-piece-a+test-piece-c', 'live', '{"test-piece-a":"an idea"}']]);
  assert.ok(repo.readText('main', 'blawg/pieces/test-piece-a.md').includes('[an idea](piece:test-piece-c)'));
  checkTree(repo, repo.head('main'));
  // saving again makes no second connection
  await page.fill('#f-desc', 'fake desc again');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/connections.json')).length, 2);
  await ctx.close();
});

test('insert image: a picture goes into a body and into an intro, and is saved with the text', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const pick = async (button, name) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]); await fc.setFiles({ name, mimeType: 'image/png', buffer: png }); };
  await selectPiece(page, 'test-piece-a');
  const was = await page.inputValue('#f-body');
  await page.evaluate(() => { const b = document.querySelector('#f-body'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); });
  await pick('#f-pic', 'My Photo.png');
  await page.waitForFunction(() => document.querySelector('#f-body').value.endsWith('![](img/my-photo.png)'));
  assert.match(await page.getAttribute('#f-preview img', 'src'), /^data:image\/png;base64,/);
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  assert.ok(repo.read('main', 'blawg/img/my-photo.png'), 'the picture was not committed');
  assert.ok(repo.readText('main', 'blawg/pieces/test-piece-a.md').includes('![](img/my-photo.png)'));
  assert.deepStrictEqual(repo.changedPaths(repo.head('main')).filter((p) => !p.startsWith('blawg/data/') && !p.startsWith('blawg/read/')).sort(), ['blawg/img/my-photo.png', 'blawg/pieces/test-piece-a.md']);   // blawg/read/ holds the plain pages, rewritten by the same save
  checkTree(repo, repo.head('main'));
  // the piece had no preview picture, so the first picture put in its text became it
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((x) => x.id === 'test-piece-a').img, 'blawg/img/my-photo.png');
  // several pictures at once: each gets its own line at the cursor, in order; dropping files on the box does the same
  await page.evaluate(() => { const b = document.querySelector('#f-body'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); });
  { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#f-pic')]); await fc.setFiles([{ name: 'One.png', mimeType: 'image/png', buffer: png }, { name: 'Two.png', mimeType: 'image/png', buffer: png }]); }
  await page.waitForFunction(() => document.querySelector('#f-body').value.endsWith('![](img/one.png)\n\n![](img/two.png)'));
  await page.evaluate(() => { const b = document.querySelector('#f-body'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); });
  await page.evaluate(async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), dt = new DataTransfer(); dt.items.add(new File([bytes], 'Dropped.png', { type: 'image/png' }));
    document.querySelector('#f-body').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, png.toString('base64'));
  await page.waitForFunction(() => document.querySelector('#f-body').value.endsWith('![](img/dropped.png)'));
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  for (const n of ['one', 'two', 'dropped']) assert.ok(repo.read('main', 'blawg/img/' + n + '.png'), n + '.png was not committed');
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((x) => x.id === 'test-piece-a').img, 'blawg/img/my-photo.png', 'the preview picture stays');
  // a second picture with the same name gets its own file; into a category intro this time
  await tab(page, 'site');
  await page.click('#s-groups .grow-row[data-i="0"] .g-intro');
  await pick('#s-pic', 'My Photo.png');
  await page.waitForFunction(() => document.querySelector('#s-groups .grow-row[data-i="0"] .g-intro').value === '![](img/my-photo-2.png)');
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.ok(repo.read('main', 'blawg/img/my-photo-2.png'));
  // a picture that is nowhere blocks the save instead of going out broken
  await selectPiece(page, 'test-piece-a');
  await page.fill('#f-body', was + '\n\n![](img/not-there.png)');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /not-there\.png is not on the site/);
  await ctx.close();
});

test('site tab: intro and categories save and survive a reload', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await tab(page, 'site');
  await page.fill('#s-intro', 'Fake intro with **bold**.');
  assert.match(await page.innerHTML('#s-intro-preview'), /<strong>bold<\/strong>/);
  const row = (i) => `#s-groups .grow-row[data-i="${i}"]`;
  await page.fill(`${row(0)} .g-name`, 'Test group alpha renamed');
  await page.click(`${row(0)} .g-down`);            // alpha is now second
  await page.click(`${row(1)} .g-vis`);             // and hidden
  assert.ok(await page.isDisabled(`${row(0)} .g-del`), 'a category with pieces can be deleted');
  await page.click('#s-add');
  await page.fill(`${row(2)} .g-name`, 'Test group gamma');
  // each category has its own intro: write two, on an existing category and on the new one
  await page.fill(`${row(0)} .g-intro`, 'Fake beta intro with ==a highlight==.');
  await page.fill(`${row(2)} .g-intro`, 'Fake gamma intro.');
  if (process.env.SITE_SHOT) await page.screenshot({ path: process.env.SITE_SHOT });
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/groups.json')), [
    { id: 'beta', name: 'Test group beta', order: 1, accent: 'orange', art: null },
    { id: 'alpha', name: 'Test group alpha renamed', order: 2, accent: 'teal', art: null, hidden: true },
    { id: 'test-group-gamma', name: 'Test group gamma', order: 3, accent: 'orange', art: null },
  ]);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/site.json')), { intro: 'Fake intro with **bold**.' });
  checkTree(repo, repo.head('main'));
  await page.reload(); await signIn(page); await page.waitForSelector('#top:not([hidden])');
  await tab(page, 'site');
  assert.strictEqual(await page.inputValue('#s-intro'), 'Fake intro with **bold**.');
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/sections.json')), { intros: { beta: 'Fake beta intro with ==a highlight==.', 'test-group-gamma': 'Fake gamma intro.' } });
  assert.strictEqual(await page.inputValue(`${row(0)} .g-intro`), 'Fake beta intro with ==a highlight==.');
  // edit one intro, clear the other by deleting its (empty) category
  await page.fill(`${row(0)} .g-intro`, 'Fake beta intro, edited.');
  await page.click(`${row(2)} .g-del`);
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/sections.json')), { intros: { beta: 'Fake beta intro, edited.' } });
  // and an emptied intro is removed
  await page.fill(`${row(0)} .g-intro`, '');
  assert.match(await noticeAfter(page, () => page.click('#s-save')), /Saved/);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/sections.json')), { intros: {} });
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/groups.json')).map((g) => g.id), ['beta', 'alpha']);
  await ctx.close();
});

test('text being typed survives a reload until it is saved', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await selectPiece(page, 'test-piece-b');
  await page.fill('#f-body', 'Fake half-written thought.');
  await page.waitForFunction(() => localStorage.getItem('blawg.editor.typing') !== null, null, { timeout: 5000 });
  assert.ok(!(await allStorage(page)).includes('half-written'), 'typed text stored in plaintext');
  await page.reload(); await signIn(page); await page.waitForSelector('#top:not([hidden])');
  await selectPiece(page, 'test-piece-b');
  await page.waitForSelector('#f-restored:not([hidden])');
  assert.strictEqual(await page.inputValue('#f-body'), 'Fake half-written thought.');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('blawg.editor.typing')), null);
  assert.ok(repo.readText('main', 'blawg/pieces/test-piece-b.md').includes('half-written'));
  await ctx.close();
});

// ---------------------------------------------------------------- connections
test('connection CRUD with searchable picker', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await tab(page, 'connections');
  await page.click('#c-new');
  await page.fill('#c-search', 'piece b');
  await page.click('#c-pick .item[data-id="test-piece-b"]');
  await page.fill('#c-search', 'seed');
  await page.fill('#c-search', 'piece c');
  await page.click('#c-pick .item[data-id="test-piece-c"]');
  await page.fill('#c-text', '');
  await page.fill('#c-label', 'fake label');
  await page.click('#c-save');
  await page.waitForSelector('#c-list .item[data-id="lk-002"]');
  // one end only is refused
  await page.click('#c-new');
  await page.click('#c-pick .item[data-id="test-piece-a"]');
  await page.click('#c-save');
  await page.waitForFunction(() => /2 or more ends/.test(document.querySelector('#notice').textContent));
  // update to live
  await page.click('#c-list .item[data-id="lk-002"]');
  await page.fill('#c-text', 'Fake words.');
  await page.selectOption('#c-state', 'live');
  assert.match(await noticeAfter(page, () => page.click('#c-save')), /Saved lk-002/);
  let w = await page.evaluate(() => window.__blawgEditor.work());
  const c = w.connections.find((x) => x.id === 'lk-002');
  assert.deepStrictEqual([c.state, c.text, c.label, c.ends.join()], ['live', 'Fake words.', 'fake label', 'test-piece-b,test-piece-c']);
  // delete
  await page.click('#c-list .item[data-id="lk-001"]');
  await page.click('#c-delete');
  await page.click('#modal-buttons button[data-answer="yes"]');
  await page.waitForFunction(() => !document.querySelector('#c-list .item[data-id="lk-001"]'));
  w = await page.evaluate(() => window.__blawgEditor.work());
  assert.deepStrictEqual(w.connections.map((x) => x.id), ['lk-002']);
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/connections.json')).map((x) => x.id), ['lk-002']);
  await ctx.close();
});

// ---------------------------------------------------------------- art
test('art upload resizes a 3000px PNG to <=1600 wide and <=400KB; assignment', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  // build a big noisy PNG in the page
  const b64png = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    const x = c.getContext('2d'); const id = x.createImageData(3000, 2000);
    for (let i = 0; i < id.data.length; i += 4) { id.data[i] = (i * 7) % 256; id.data[i + 1] = Math.random() * 255; id.data[i + 2] = (i / 4000) % 256; id.data[i + 3] = 255; }
    x.putImageData(id, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  });
  const big = Buffer.from(b64png, 'base64');
  assert.ok(big.length > 400 * 1024 && big.readUInt32BE(16) === 3000, 'fixture image not big');
  await tab(page, 'art');
  await page.setInputFiles('#a-file', { name: 'Big Test Picture.PNG', mimeType: 'image/png', buffer: big });
  await page.waitForSelector('#a-up-info');
  await page.fill('#a-name', 'Test big picture');
  await page.click('#a-upload');
  await page.waitForSelector('#a-list .item[data-id="test-big-picture"]');
  // the picture is committed, resized
  const buf = repo.read('main', 'blawg/art/big-test-picture.png');
  assert.ok(buf, 'the picture was not committed');
  assert.strictEqual(buf.slice(1, 4).toString(), 'PNG');
  const w = buf.readUInt32BE(16);
  assert.ok(w <= 1600, `width ${w}`);
  assert.ok(buf.length <= 400 * 1024, `bytes ${buf.length}`);
  // assign to two essays, a type default, a group, the gallery
  await tab(page, 'art');
  await page.click('#a-list .item[data-id="test-big-picture"]');
  await page.check('#a-pieces input[value="test-piece-a"]');
  await page.check('#a-pieces input[value="test-piece-c"]');
  await page.check('#a-types input[value="Case study"]');
  await page.check('#a-groups input[value="beta"]');
  await page.check('#a-gallery');
  assert.match(await noticeAfter(page, () => page.click('#a-apply')), /Saved/);
  const d = await page.evaluate(() => window.__blawgEditor.work());
  assert.deepStrictEqual(d.pieces.filter((x) => x.art.includes('test-big-picture')).map((x) => x.id), ['test-piece-a', 'test-piece-c']);
  assert.strictEqual(d.art.assign.type['Case study'], 'test-big-picture');
  assert.strictEqual(d.art.assign.group.beta, 'test-big-picture');
  assert.ok(d.art.gallery.includes('test-big-picture'));
  // ascii file from assets/ascii that is not in the library yet
  await page.selectOption('#a-ascii', 'assets/ascii/test-rock.js');
  await page.click('#a-add-file');
  await page.waitForSelector('#a-list .item[data-id="test-rock"]');
  await ctx.close();
});

// ---------------------------------------------------------------- import / export
test('import valid changeset: diff with + ~ − and cascade, accept stacks; .md import; export round trip', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await pasteImport(page, { changeset: 1, author: 'claude', note: 'fake test changeset', ops: [
    { op: 'create', kind: 'piece', id: 'test-piece-e', set: { title: 'Test piece E', desc: 'fake', group: 'beta', type: 'Question', state: 'live', body: 'Fake body E.' } },
    { op: 'update', kind: 'piece', id: 'test-piece-c', set: { desc: 'Fake new desc C' } },
    { op: 'create', kind: 'connection', id: 'lk-002', set: { ends: ['test-piece-e', 'test-piece-c'], text: '', label: '', state: 'live' } },
    { op: 'delete', kind: 'piece', id: 'test-piece-b' },
    { op: 'assign', kind: 'art', target: 'type', key: 'Note', art: ['test-tree'] },
  ] });
  await page.waitForSelector('#i-diff');
  assert.strictEqual(await page.isDisabled('#i-accept'), false);
  const plus = await page.textContent('#i-diff .e[data-sign="+"][data-id="test-piece-e"]');
  assert.match(plus, /Test piece E/);
  const tilde = await page.textContent('#i-diff .e[data-sign="~"][data-id="test-piece-c"]');
  assert.match(tilde, /desc: Fake seed piece C\.\s*→\s*Fake new desc C/);
  assert.ok(await page.isVisible('#i-diff .e[data-sign="-"][data-id="test-piece-b"]'));
  assert.match(await page.textContent('#i-diff .e[data-sign="-"][data-id="lk-001"]'), /goes with a deleted piece/);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.pendingOps()), 0, 'applied before accept');
  await page.click('#i-accept');
  await page.waitForSelector('#pub-diff');
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.pendingOps()), 5);
  // .md with front matter
  await pasteImport(page, '---\ntitle: Test piece F\ngroup: alpha\ntype: Log\nstate: draft\ndesc: fake f\n---\nFake body F.\n');
  await page.waitForSelector('#i-diff');
  assert.match(await page.textContent('#i-diff'), /Test piece F/);
  await page.click('#i-accept');
  await page.waitForSelector('#pub-diff');
  const w = await page.evaluate(() => window.__blawgEditor.work());
  const f = w.pieces.find((x) => x.id === 'test-piece-f');
  assert.deepStrictEqual([f.state, f.type, f.bodyText.trim()], ['draft', 'Log', 'Fake body F.']);
  // export and re-import into a fresh device gives the same result
  await tab(page, 'import');
  await page.click('#x-export');
  const exported = JSON.parse(await page.textContent('#x-out'));
  assert.strictEqual(exported.changeset, 1); assert.strictEqual(exported.ops.length, 6);
  const fresh = await open(browser, new MockRepo({ token: TOKEN, fixtureDir: FIX }));
  await firstRun(fresh.page);
  await pasteImport(fresh.page, exported);
  await fresh.page.waitForSelector('#i-diff');
  await fresh.page.click('#i-accept');
  const w2 = await fresh.page.evaluate(() => window.__blawgEditor.work());
  const strip = (d) => JSON.stringify({ p: d.pieces, c: d.connections, a: d.art });
  assert.strictEqual(strip(w2), strip(w));
  await fresh.ctx.close();
  await ctx.close();
});

test('import invalid changeset lists every reason and cannot be accepted', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await pasteImport(page, { changeset: 1, author: 'robot', ops: [
    { op: 'update', kind: 'piece', id: 'no-such-piece', set: { desc: 'x' } },
    { op: 'create', kind: 'piece', id: 'test-dup', set: { title: 'Test piece A', group: 'alpha', state: 'draft' } },
    { op: 'create', kind: 'piece', id: 'test-bad-enum', set: { title: 'Test bad enum', group: 'nogroup', type: 'Essay', state: 'published' } },
    { op: 'delete', kind: 'piece', id: 'test-piece-c' },
    { op: 'create', kind: 'connection', id: 'lk-009', set: { ends: ['test-piece-a', 'test-piece-c'], state: 'draft' } },
    { op: 'create', kind: 'connection', id: 'lk-010', set: { ends: ['test-piece-a', 'ghost-piece'], state: 'draft' } },
    { op: 'update', kind: 'piece', id: 'test-piece-a', set: { img: 'blawg/img/Bad Name.webp' } },
    { op: 'create', kind: 'art', id: 'bad-art', set: { name: 'x', kind: 'img', src: 'blawg/art/UPPER.PNG' } },
    { op: 'frobnicate', kind: 'piece', id: 'x' },
  ], files: { 'blawg/img/Bad.webp': 'AAAA' } });
  await page.waitForSelector('#i-ops');
  assert.ok(await page.isDisabled('#i-accept'));
  assert.ok(!(await page.isVisible('#i-diff')));
  const txt = (await page.textContent('#i-result')).replace(/\s+/g, ' ');
  for (const re of [/bad author "robot"/, /unknown piece id "no-such-piece"/, /duplicate title/, /bad group "nogroup"/, /bad type "Essay"/, /bad state "published"/,
    /connection to unknown or deleted piece "test-piece-c"/, /connection to unknown or deleted piece "ghost-piece"/, /bad image filename/, /bad art filename/, /bad op "frobnicate"/, /bad filename "blawg\/img\/Bad\.webp"/]) assert.match(txt, re);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.pendingOps()), 0);
  // not JSON at all
  await pasteImport(page, 'this is not json');
  await page.waitForSelector('#i-errors');
  assert.match(await page.textContent('#i-errors'), /Not valid JSON/);
  await ctx.close();
});

// ---------------------------------------------------------------- saving
test('every save is one commit on main under blawg/ and the tree passes the repo check', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const start = repo.head('main');
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await newPiece(page, { title: HIDDEN_TITLE, desc: 'fake hidden desc', body: HIDDEN_BODY });
  await newPiece(page, { title: 'Test piece G', desc: 'fake shown G', shown: true, body: 'Fake shown body G.' });
  const commits = repo.commitsAfter('main', start);
  assert.strictEqual(commits.length, 2);
  for (const c of commits) assert.ok(repo.changedPaths(c).every((p) => p.startsWith('blawg/')), 'path outside blawg/');
  assert.strictEqual(repo.refs.size, 1, 'a branch other than main was created');
  const pieces = JSON.parse(repo.readText('main', 'blawg/data/pieces.json'));
  assert.ok(pieces.find((x) => x.id === 'test-piece-g' && x.state === 'live' && x.body === true));
  assert.ok(pieces.find((x) => x.id === 'test-hidden-zebra-quokka' && x.state === 'draft' && x.body === true));
  assert.strictEqual(repo.readText('main', 'blawg/data/drafts.enc'), null);
  assert.strictEqual(await page.textContent('#save-state'), 'saved');
  checkTree(repo, repo.head('main'));
  await ctx.close();
});

test('remote changed since load: re-applies on top, asks only about fields both changed', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  // a change lands on main meanwhile: A.desc (conflict), B.title (no conflict), C.group (no conflict)
  const pieces = JSON.parse(repo.readText('main', 'blawg/data/pieces.json'));
  pieces[0].desc = 'Theirs: desc A'; pieces[1].title = 'Test piece B renamed'; pieces[2].group = 'beta';
  repo.pushOutside('main', { 'blawg/data/pieces.json': '[\n' + pieces.map((p) => '  ' + JSON.stringify(p)).join(',\n') + '\n]\n' });
  const outside = repo.head('main');
  await selectPiece(page, 'test-piece-a');
  await page.fill('#f-desc', 'Mine: desc A');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /changed on GitHub/);
  await selectPiece(page, 'test-piece-c');
  await page.fill('#f-desc', 'Mine: desc C');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /changed on GitHub/);
  assert.strictEqual(repo.head('main'), outside, 'committed with an open conflict');
  await tab(page, 'unsaved');
  const boxes = await page.$$('#pub-conflicts .conflict');
  assert.strictEqual(boxes.length, 1, 'only one field conflicts');
  assert.match(await boxes[0].textContent(), /piece test-piece-a.*desc.*Mine: desc A.*Theirs: desc A/s);
  await page.check('#pub-conflicts input[value="mine"]');
  await page.click('#pub-go');
  await page.waitForSelector('#pub-ok', { timeout: 20000 });
  assert.deepStrictEqual(repo.commits.get(repo.head('main')).parents, [outside]);
  const by = Object.fromEntries(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).map((p) => [p.id, p]));
  assert.strictEqual(by['test-piece-a'].desc, 'Mine: desc A');
  assert.strictEqual(by['test-piece-b'].title, 'Test piece B renamed');
  assert.strictEqual(by['test-piece-c'].desc, 'Mine: desc C');
  assert.strictEqual(by['test-piece-c'].group, 'beta');
  await ctx.close();
});

test('a save GitHub refuses is kept in the browser and goes through later, on top of a remote that moved', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  repo.token = 'github_pat_ROTATED0000000000000000000000';   // GitHub now refuses the saved token
  await selectPiece(page, 'test-piece-b');
  await page.fill('#f-desc', 'Mine: desc B');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Not saved to GitHub.*kept in this browser/s);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.pendingOps()), 1);
  assert.strictEqual(await page.textContent('#save-state'), '1 unsaved');
  assert.ok(!(await allStorage(page)).includes('Mine: desc B'), 'unsaved change stored in plaintext');
  repo.token = TOKEN;
  const pieces = JSON.parse(repo.readText('main', 'blawg/data/pieces.json'));
  pieces[0].title = 'Test piece A renamed elsewhere';
  repo.pushOutside('main', { 'blawg/data/pieces.json': JSON.stringify(pieces) });
  await page.reload(); await signIn(page); await page.waitForSelector('#top:not([hidden])');
  await tab(page, 'unsaved');
  await page.click('#pub-go');
  await page.waitForSelector('#pub-ok', { timeout: 20000 });
  const by = Object.fromEntries(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).map((p) => [p.id, p]));
  assert.strictEqual(by['test-piece-a'].title, 'Test piece A renamed elsewhere');
  assert.strictEqual(by['test-piece-b'].desc, 'Mine: desc B');
  await ctx.close();
});

test('connection passages: anchor via selection, highlight, clear, save with quotes', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await tab(page, 'connections');
  await page.click('#c-list .item[data-id="lk-001"]');
  // both ends side by side; B has no body, so it can't be anchored
  assert.match(await page.textContent('#c-passages .passage[data-id="test-piece-b"] .qbody'), /no body yet/);
  assert.ok(await page.isDisabled('#c-passages .q-anchor[data-id="test-piece-b"]'));
  const select = (id, text) => page.evaluate(([id, text]) => {
    const box = document.querySelector(`#c-passages .qbody[data-id="${id}"]`);
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const at = n.data.indexOf(text);
      if (at >= 0) { const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + text.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; }
    }
    return false;
  }, [id, text]);
  // anchor without a selection is refused
  await page.click('#c-passages .q-anchor[data-id="test-piece-a"]');
  await page.waitForFunction(() => /Select some text/.test(document.querySelector('#notice').textContent));
  assert.ok(await select('test-piece-a', 'body text for **test piece A**'));
  await page.click('#c-passages .q-anchor[data-id="test-piece-a"]');
  assert.strictEqual(await page.textContent('#c-passages .qbody[data-id="test-piece-a"] mark.hl-first'), 'body text for **test piece A**');
  // clear, then anchor a shorter passage
  await page.click('#c-passages .q-clear[data-id="test-piece-a"]');
  assert.strictEqual(await page.$('#c-passages .qbody mark'), null);
  assert.ok(await select('test-piece-a', 'Fake body text'));
  await page.click('#c-passages .q-anchor[data-id="test-piece-a"]');
  assert.match(await noticeAfter(page, () => page.click('#c-save')), /Saved lk-001/);
  const c = (await page.evaluate(() => window.__blawgEditor.work())).connections.find((x) => x.id === 'lk-001');
  assert.deepStrictEqual(c.quotes, { 'test-piece-a': 'Fake body text' });
  // highlight colours: first end orange, others teal
  const col = await page.evaluate(() => getComputedStyle(document.querySelector('#c-passages mark.hl-first')).backgroundColor);
  assert.strictEqual(col, 'rgb(255, 138, 61)');
  assert.deepStrictEqual(JSON.parse(repo.readText('main', 'blawg/data/connections.json'))[0].quotes, { 'test-piece-a': 'Fake body text' });
  checkTree(repo, repo.head('main'));
  await ctx.close();
});

test('quotes in changesets: invalid quote flagged; valid one with a warning; a passage that is in no body blocks the save', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await pasteImport(page, { changeset: 1, ops: [{ op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: { 'test-piece-a': 'words that are not in the body' } } }] });
  await page.waitForSelector('#i-ops');
  assert.match(await page.textContent('#i-ops'), /quote for "test-piece-a" is not found verbatim in its body/);
  assert.ok(await page.isDisabled('#i-accept'));
  await pasteImport(page, { changeset: 1, ops: [{ op: 'update', kind: 'connection', id: 'lk-001', set: { quotes: { 'test-piece-z': 'x' } } }] });
  await page.waitForSelector('#i-ops');
  assert.match(await page.textContent('#i-ops'), /not an end of lk-001/);
  // valid: a quote in A's live body, and one on seed C (no body yet: warn, don't block)
  await pasteImport(page, { changeset: 1, author: 'claude', ops: [
    { op: 'create', kind: 'connection', id: 'lk-002', set: { ends: ['test-piece-a', 'test-piece-c'], text: '', label: '', state: 'live', quotes: { 'test-piece-a': 'Fake body text', 'test-piece-c': 'a passage C does not have yet' } } }] });
  await page.waitForSelector('#i-diff');
  assert.match(await page.textContent('#i-ops'), /warning: quote for "test-piece-c" can't be checked yet/);
  assert.match(await page.textContent('#i-diff'), /quotes:.*Fake body text/);
  assert.strictEqual(await page.isDisabled('#i-accept'), false);
  await page.click('#i-accept');
  await page.waitForSelector('#pub-diff');
  // the passage is not in any body: the save is blocked and main does not move
  const before = repo.head('main');
  await page.click('#pub-go');
  await page.waitForSelector('#pub-err');
  assert.match(await page.textContent('#pub-err'), /lk-002: the passage anchored in "test-piece-c" is not in its body/);
  assert.strictEqual(repo.head('main'), before);
  await ctx.close();
});

test('real data smoke: loads the worktree blawg/data unchanged, round-trips byte-identical, edit passes the repo check', async (browser) => {
  const fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
  const ROOT = path.join(__dirname, '..', '..');
  if (!fs.existsSync(path.join(ROOT, 'blawg', 'data', 'pieces.json'))) { console.log('      (no blawg/data in this checkout: skipped)'); return; }
  const repo = new MockRepo({ token: TOKEN, fixtureDir: [[path.join(ROOT, 'blawg'), 'blawg'], [path.join(ROOT, 'assets', 'ascii'), 'assets/ascii']] });
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  const disk = {};
  for (const f of ['pieces', 'connections', 'art', 'groups', 'site']) disk[`blawg/data/${f}.json`] = fs.readFileSync(path.join(ROOT, 'blawg', 'data', `${f}.json`), 'utf8');
  const out = await page.evaluate(() => window.__blawgEditor.model.serialize(window.__blawgEditor.work()).text);
  for (const [p, t] of Object.entries(disk)) assert.ok(out[p] === t, `${p} does not round-trip byte-identical`);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.work().pieces.length), JSON.parse(disk['blawg/data/pieces.json']).length);
  await tab(page, 'unsaved');
  assert.match(await page.textContent('#main'), /No unsaved changes/);
  // one small edit to a real seed's desc, publish to the mock, then the repo check passes on the result
  const id = JSON.parse(disk['blawg/data/pieces.json'])[0].id;
  await selectPiece(page, id);
  await page.fill('#f-desc', (await page.inputValue('#f-desc')) + ' (fake test edit)');
  assert.match(await noticeAfter(page, () => page.click('#f-save')), /Saved/);
  const head = repo.head('main');
  assert.deepStrictEqual(repo.changedPaths(head).sort(), ['blawg/data/pieces.json']);
  checkTree(repo, head);
  await ctx.close();
});

// a fake Anthropic for the operator: plays back scripted turns, records the requests
function mockModel(page, turns) {
  const sent = [];
  page.route('https://api.anthropic.com/**', (route) => {
    const req = route.request();
    sent.push({ key: req.headers()['x-api-key'], body: JSON.parse(req.postData()) });
    const t = turns.shift();
    if (!t) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"script ran out"}}' });
    if (t.status) return route.fulfill({ status: t.status, contentType: 'application/json', body: JSON.stringify({ error: { message: t.message || '' } }) });
    const content = t.map((b, i) => (typeof b === 'string' ? { type: 'text', text: b } : { type: 'tool_use', id: `tu${sent.length}_${i}`, name: b[0], input: b[1] }));
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ content, stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }) });
  });
  return sent;
}
const AI_KEY = 'sk-ant-TESTONLY-0000';
async function setAiKey(page) {
  await tab(page, 'settings');
  await page.fill('#s-ai-key-anthropic', AI_KEY);
  await noticeAfter(page, () => page.click('#s-ai-save'));
}
const BODY_A = 'Fake paragraph one about rivers.\n\nFake paragraph two about tools.\n';

test('operator: a command becomes a reviewed diff, one commit, and can be undone', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  repo.pushOutside('main', { 'blawg/pieces/test-piece-a.md': BODY_A });
  const start = repo.head('main');
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await tab(page, 'operator');
  assert.ok(await page.isVisible('#o-nokey'));
  assert.ok(await page.isDisabled('#o-run'));
  await setAiKey(page);
  const stored = await allStorage(page);
  assert.ok(!stored.includes(AI_KEY), 'the API key is not stored in the clear');
  const sent = mockModel(page, [
    [['read', { targets: ['test-piece-a'] }]],
    [['edit_text', { target: 'test-piece-a', find: 'Fake paragraph one about rivers.\n\nFake paragraph two about tools.', replace: 'Fake paragraph two about tools.\n\nFake paragraph one about rivers.\n\nDictated closing line.' }],
     ['change', { ops: [{ op: 'update', kind: 'piece', id: 'test-piece-b', set: { group: 'alpha' } }] }]],
    ['Swapped the two paragraphs of Test piece A, added your line, and moved Test piece B to Alpha.'],
  ]);
  await tab(page, 'operator');
  await page.fill('#o-cmd', 'In Test piece A swap the two paragraphs and add "Dictated closing line." at the end. Move Test piece B to Alpha.');
  await page.click('#o-run');
  await page.waitForSelector('#o-reply');
  assert.strictEqual(sent[0].key, AI_KEY);
  assert.match(sent[0].body.messages[0].content, /test-piece-a \| Test piece A/);
  assert.match(await page.textContent('#o-steps'), /read "Test piece A"[\s\S]*edited "Test piece A"[\s\S]*update piece test-piece-b/);
  assert.strictEqual(await page.locator('#o-foreign').count(), 0, 'moved and dictated words are his');
  assert.match(await page.textContent('#o-diff'), /Test piece B[\s\S]*group/);
  assert.match(await page.innerHTML('#o-review'), /<ins class="">[^<]*Dictated closing line\./);
  assert.strictEqual(repo.commitsAfter('main', start).length, 0, 'nothing is saved before he says so');
  await page.click('#o-save');
  await page.waitForSelector('#o-saved');
  assert.strictEqual(repo.commitsAfter('main', start).length, 1);
  assert.strictEqual(repo.readText('main', 'blawg/pieces/test-piece-a.md'), 'Fake paragraph two about tools.\n\nFake paragraph one about rivers.\n\nDictated closing line.\n');
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((p) => p.id === 'test-piece-b').group, 'alpha');
  assert.ok(repo.changedPaths(repo.head('main')).every((p) => p.startsWith('blawg/')));
  checkTree(repo, repo.head('main'));
  // undo: a new commit whose files are exactly the ones before
  const saved = repo.head('main');
  assert.match(await noticeAfter(page, () => page.click('#o-undo')), /Undone/);
  assert.strictEqual(repo.commitsAfter('main', start).length, 2);
  assert.deepStrictEqual(repo.flat(repo.head('main')), repo.flat(start));
  assert.deepStrictEqual(repo.commits.get(repo.head('main')).parents, [saved]);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.work().pieces.find((p) => p.id === 'test-piece-b').group), 'beta');
  await ctx.close();
});

test('operator: words that are not his are flagged; follow-up, keep as unsaved, start over, and errors', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  repo.pushOutside('main', { 'blawg/pieces/test-piece-a.md': BODY_A });
  const start = repo.head('main');
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await setAiKey(page);
  const turns = [
    [['edit_text', { target: 'test-piece-a', find: 'about rivers.', replace: 'about rivers. Indeed, rivers are profoundly instructive.' }]],
    ['Added a sentence to Test piece A.'],
  ];
  const sent = mockModel(page, turns);
  await tab(page, 'operator');
  await page.fill('#o-cmd', 'tidy up Test piece A');
  await page.click('#o-run');
  await page.waitForSelector('#o-reply');
  assert.match(await page.textContent('#o-foreign'), /1 added passage is not in your command/);
  assert.match(await page.innerHTML('#o-review'), /<ins class="foreign">[^<]*Indeed, rivers are profoundly instructive\./);
  // follow-up in the same session: the earlier edit is still there and gets corrected
  turns.push([['edit_text', { target: 'test-piece-a', find: ' Indeed, rivers are profoundly instructive.', replace: '' }], ['change', { ops: [{ op: 'update', kind: 'piece', id: 'test-piece-a', set: { title: 'Rivers' } }] }]], ['Removed it and renamed the piece to Rivers.']);
  await page.fill('#o-cmd', 'no, remove that sentence. rename the piece to Rivers');
  await page.click('#o-run');
  await page.waitForFunction(() => /Removed it/.test((document.querySelector('#o-reply') || {}).textContent || ''));
  assert.match(sent.at(-1).body.messages.find((m) => typeof m.content === 'string' && /follow-up/.test(m.content)).content, /remove that sentence/);
  assert.strictEqual(await page.locator('#o-foreign').count(), 0);
  assert.strictEqual(await page.locator('#o-review .rv[data-field="body"]').count(), 0, 'the body is back to what it was');
  assert.match(await page.innerHTML('#o-review'), /<ins class="">Rivers<\/ins>/);
  await page.click('#o-keep');
  await page.waitForSelector('#pub-diff');
  assert.match(await page.textContent('#pub-diff'), /title/);
  assert.strictEqual(repo.commitsAfter('main', start).length, 0);
  assert.strictEqual(await page.evaluate(() => window.__blawgEditor.work().pieces.find((p) => p.id === 'test-piece-a').title), 'Rivers');
  // an invalid op never reaches the diff; the model is told why
  turns.push([['change', { ops: [{ op: 'update', kind: 'piece', id: 'no-such-piece', set: { title: 'x' } }] }]], ['I could not find that piece. Which one do you mean?']);
  await tab(page, 'operator');
  await page.fill('#o-cmd', 'rename the ghost piece');
  await page.click('#o-run');
  await page.waitForSelector('#o-reply');
  assert.strictEqual(sent.at(-1).body.messages.at(-1).content[0].is_error, true);
  assert.match(sent.at(-1).body.messages.at(-1).content[0].content, /unknown piece id/);
  assert.strictEqual(await page.locator('#o-save').count(), 0);
  await page.click('#o-reset');
  assert.strictEqual(await page.locator('#o-reply').count(), 0);
  // a refused key is said plainly and nothing changes
  turns.push({ status: 401 });
  await page.fill('#o-cmd', 'anything');
  await page.click('#o-run');
  await page.waitForSelector('#o-error');
  assert.match(await page.textContent('#o-error'), /refused the API key/);
  // forgetting the key removes it from this browser
  await tab(page, 'settings');
  await noticeAfter(page, () => page.click('#s-ai-forget'));
  assert.ok(!(await allStorage(page)).includes('blawg.editor.operator'));
  await ctx.close();
});

test('operator: an OpenAI key and model run the same change; each key goes only to its own provider', async (browser) => {
  const repo = new MockRepo({ token: TOKEN, fixtureDir: FIX });
  const start = repo.head('main');
  const { ctx, page } = await open(browser, repo);
  await firstRun(page);
  await tab(page, 'settings');
  // a model whose key is missing is refused in settings
  await page.selectOption('#s-ai-model', 'gpt-6.2-sol');
  assert.match(await noticeAfter(page, () => page.click('#s-ai-save')), /needs an OpenAI API key/);
  await page.fill('#s-ai-key-anthropic', AI_KEY);
  await page.fill('#s-ai-key-openai', 'sk-OPENAI-TESTONLY');
  await page.selectOption('#s-ai-model', 'gpt-6.2-sol');
  await noticeAfter(page, () => page.click('#s-ai-save'));
  assert.ok(!(await allStorage(page)).includes('sk-OPENAI-TESTONLY'));
  const sent = [], turns = [
    [{ type: 'function_call', call_id: 'c1', name: 'change', arguments: JSON.stringify({ ops: [{ op: 'update', kind: 'piece', id: 'test-piece-b', set: { title: 'Renamed B' } }] }) }],
    [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Renamed Test piece B to Renamed B.' }] }],
  ];
  let other = 0;
  await page.route('https://api.anthropic.com/**', (r) => { other++; r.abort(); });
  await page.route('https://api.openai.com/**', (route) => { const req = route.request(); sent.push({ auth: req.headers().authorization, body: JSON.parse(req.postData()) });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ output: turns.shift(), status: 'completed' }) }); });
  await tab(page, 'operator');
  assert.match(await page.textContent('#o-model'), /GPT-6\.2 Sol/);
  await page.fill('#o-cmd', 'rename Test piece B to "Renamed B"');
  await page.click('#o-run');
  await page.waitForSelector('#o-reply');
  assert.strictEqual(sent[0].auth, 'Bearer sk-OPENAI-TESTONLY');
  assert.strictEqual(sent[0].body.model, 'gpt-6.2-sol');
  assert.ok(!JSON.stringify(sent).includes(AI_KEY)); assert.strictEqual(other, 0);
  assert.strictEqual(await page.locator('#o-foreign').count(), 0);
  await page.click('#o-save');
  await page.waitForSelector('#o-saved');
  assert.strictEqual(repo.commitsAfter('main', start).length, 1);
  assert.strictEqual(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((p) => p.id === 'test-piece-b').title, 'Renamed B');
  // a model id typed by hand is kept and used
  await tab(page, 'settings');
  await page.selectOption('#s-ai-model', '');
  await page.fill('#s-ai-custom', 'gpt-6.3-astra');
  await noticeAfter(page, () => page.click('#s-ai-save'));
  await tab(page, 'operator');
  assert.match(await page.textContent('#o-model'), /gpt-6\.3-astra/);
  await ctx.close();
});

test('GitHub unreachable: loads the files this site serves, read-only (empty when absent)', async (browser) => {
  const { ctx, page } = await open(browser, null);
  await firstRun(page);
  assert.match(await page.textContent('#branch-note'), /read-only/);
  const n = await page.evaluate(() => window.__blawgEditor.work().pieces.length);
  const fs = require('fs');
  const real = path.join(__dirname, '..', '..', 'blawg', 'data', 'pieces.json');
  const expected = fs.existsSync(real) ? JSON.parse(fs.readFileSync(real, 'utf8')).length : 0;
  assert.strictEqual(n, expected);
  await tab(page, 'unsaved');
  await ctx.close();
});

(async () => {
  const filter = process.argv[2] || '';
  const browser = await chromium.launch();
  let pass = 0, fail = 0;
  for (const t of tests) {
    if (filter && !t.name.includes(filter)) continue;
    const t0 = Date.now();
    try { await t.fn(browser); pass++; console.log(`PASS  ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }
    catch (e) { fail++; console.log(`FAIL  ${t.name}\n      ${String(e && e.stack || e).split('\n').slice(0, 4).join('\n      ')}`); }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
