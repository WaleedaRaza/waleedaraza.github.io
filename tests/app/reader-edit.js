// The reader's home, links and in-page editing, against an in-memory GitHub. node tests/app/reader-edit.js <base url> [shot dir] [chromium|webkit]
const pw = require('playwright');
const path = require('path');
const assert = require('assert');
const { MockRepo } = require('../editor/mockgh');
const BASE = process.argv[2], SHOTS = process.argv[3] || '', ENGINE = process.argv[4] || 'chromium';
const ROOT = path.join(__dirname, '..', '..');
const ID = 'think-about-the-tool-until-you-think-through-it';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PHIL = '.snav .sb[title="What I hold true"]';

(async () => {
  const browser = await pw[ENGINE].launch();
  for (const [name, opts] of [['phone', { viewport: { width: 390, height: 844 }, isMobile: ENGINE !== 'firefox', hasTouch: true }], ['desktop', { viewport: { width: 1440, height: 900 } }]]) {
    if (ENGINE === 'webkit') delete opts.isMobile, opts.isMobile = name === 'phone';
    const repo = new MockRepo({ owner: 'WaleedaRaza', repo: 'waleedaraza.github.io', token: 'tok', fixtureDir: [[path.join(ROOT, 'blawg'), 'blawg']] });
    const ctx = await browser.newContext(opts), page = await ctx.newPage(), errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://api.github.com/**', (r) => repo.handle(r));
    const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${ENGINE}-${name}-${n}.png`) }); };
    const tap = (sel) => (name === 'phone' ? page.tap(sel) : page.click(sel));

    // visitor: home has Home + one button per shown section, with counts
    if (name === 'phone') {
      // the words are in the page itself: with script off, or the text renderer unreadable, the visitor still gets the intro and a link to every piece
      { const c2 = await browser.newContext({ ...opts, javaScriptEnabled: false }), p2 = await c2.newPage(); await p2.goto(BASE);
        assert.ok(await p2.locator('#plain a[href^="read/"]').count() >= 1); await p2.click('#plain a[href^="read/"]'); assert.ok((await p2.locator('body').innerText()).length > 400, 'the plain piece page has the piece'); await c2.close(); }
      await page.route('**/app/md.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'var x = (;' }));
      await page.goto(BASE); await page.waitForSelector('#plainnote'); assert.ok(await page.locator('#plain a[href^="read/"]').count() >= 1); await page.unroute('**/app/md.js'); errs.length = 0;
      assert.equal(await page.evaluate(() => !!window.BlawgAdmin), false, 'the edit code is not fetched for a visitor');
      // a data file that fails twice still loads; one that keeps failing offers "Try again", which works once the file answers
      let fails = 2; await page.route('**/data/pieces.json', (r) => (fails-- > 0 ? r.abort() : r.continue()));
      await page.goto(BASE); await page.waitForSelector('.snav .sb'); assert.ok(fails <= 0, 'the failed file was asked for again');
      fails = 3; await page.goto(BASE); await page.waitForSelector('#retry'); assert.ok(await page.locator('#plain a[href^="read/"]').count() >= 1, 'the plain version shows while the data will not load'); await page.click('#retry'); await page.waitForSelector('.snav .sb');
      await page.unroute('**/data/pieces.json');
      // the font host never answering must not hold the page back
      await page.route('https://fonts.googleapis.com/**', () => {}); await page.goto(BASE, { waitUntil: 'commit' }); await page.waitForSelector('.snav .sb', { timeout: 8000 }); await page.unroute('https://fonts.googleapis.com/**');
    }
    await page.goto(BASE); await page.waitForSelector('.snav .sb');
    // the TV is a still picture with one video over it: nothing is drawn live, and going through the gallery never keeps more than one
    await page.waitForSelector('.hleft .tv img.art.on'); await page.waitForSelector('.hleft .tv video', { state: 'attached' });
    for (let k = 0; k < 6; k++) { await tap('.hleft .tv .arr.r'); await page.waitForTimeout(120); }
    for (let k = 0; k < 6; k++) { await tap('.hleft .tv .arr.l'); await page.waitForTimeout(120); }
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('video').length, document.querySelectorAll('canvas, .tv pre').length, !!window.AsciiField]), [1, 0, false], 'one video, no live art');
    assert.equal(await page.locator('.snav .sb').count(), 7);
    const MAKE = parseInt(await page.locator('.snav .sb[title="What I make and how"] em').innerText(), 10);
    assert.equal(await page.locator('.snav .sb.on span').innerText(), 'Home');
    assert.ok((await page.locator('.htext').innerText()).includes('welcome'));
    assert.equal(await page.locator('.adm-pill, .go2.adm').count(), 0);
    const tvBox = await page.locator('.tv').boundingBox(), navBox = await page.locator('.snav').boundingBox();
    assert.ok(navBox.y > tvBox.y + tvBox.height - 1, 'buttons sit under the TV');
    if (name === 'phone') assert.ok(navBox.y + navBox.height < 844, 'all seven buttons are on the first screen of a phone');
    await page.waitForTimeout(1200); await shot('home');
    // the TV opens in a window view and closes back
    await tap('.tv .exp'); await page.waitForSelector('#tvwin .tv .art.on');
    const big = await page.locator('#tvwin .tv').boundingBox(); assert.ok(big.width >= tvBox.width, 'the window view is at least as wide'); if (name === 'desktop') assert.ok(big.width > tvBox.width * 1.8);
    await tap('#tvwin .tv .arr.r'); await page.waitForTimeout(300); await shot('tv-window');
    await tap('#tvwin .x'); await page.waitForSelector('#tvwin', { state: 'detached' }); await page.waitForSelector('.hleft .tv .art.on');
    assert.ok((await page.locator('.hleft .tvcap .n').innerText()).startsWith('2 /'), 'the page TV carries on from the piece the window showed');
    // a section: the words change, its pieces are listed
    await tap(PHIL); await page.waitForSelector('.htext .ghead');
    assert.equal(await page.locator('.htext .ghead h2').innerText(), 'What I hold true');
    assert.ok(await page.locator('.htext .prow').count() >= 1);
    assert.ok(!(await page.locator('.htext').innerText()).includes('welcome'));
    await page.waitForTimeout(500); await shot('section');
    await tap('.htext .prow'); await page.waitForSelector('.pane .pb p');   // whichever piece is first, its words show in the pane
    // the essay: links to pieces that are not out yet still show, and say what they are
    await page.goto(BASE + '#p=' + ID); await page.waitForSelector('.essay .body a.plink');
    assert.ok(await page.locator('.essay .body a.plink.off').count() >= 1);
    await tap('.essay .body a.plink.off >> nth=0'); await page.waitForSelector('#peek');
    assert.ok((await page.locator('#peek').innerText()).toLowerCase().includes('not written yet'));
    await shot('peek');

    // sign in
    await page.goto(BASE + '#edit'); await page.waitForSelector('.ax input[type=password]');
    await page.fill('.ax input[type=password]', 'wrong'); await tap('.ax button[type=submit]');
    await page.waitForFunction(() => /refused/.test(document.querySelector('.ax .hint').textContent));
    await page.fill('.ax input[type=password]', 'tok'); await tap('.ax button[type=submit]');
    await page.waitForSelector('.adm-pill'); await page.waitForSelector('.snav .sb');
    // write a section intro
    await tap(PHIL); await page.waitForSelector('.htext a.adm');
    await tap('.htext a.adm >> nth=0'); await page.waitForSelector('.ax textarea');
    await page.fill('.ax textarea', 'A test intro with a ==marked bit==.');
    await shot('edit-intro');
    await tap('.ax .save .go'); await page.waitForSelector('.htext .intro mark', { timeout: 15000 });
    assert.equal(JSON.parse(repo.readText('main', 'blawg/data/sections.json')).intros.phil, 'A test intro with a ==marked bit==.');
    assert.ok(repo.readText('main', 'blawg/index.html').includes('A test intro with a <mark>marked bit</mark>.'), 'the save rewrote the plain home');
    assert.deepEqual(repo.changedPaths(repo.head('main')).sort(), ['blawg/data/sections.json', 'blawg/index.html']);
    // edit the piece: highlight a passage, link another to a piece
    await page.goto(BASE + '#e=' + ID); await page.waitForSelector('.ax textarea');
    const sel = async (words) => page.evaluate((w) => { const t = document.querySelector('.ax textarea'), i = t.value.indexOf(w); t.focus(); t.setSelectionRange(i, i + w.length); t.dispatchEvent(new Event('select')); }, words);
    await sel('an extension of my will'); await tap('.ax .tb .hl');
    assert.ok((await page.inputValue('.ax textarea')).includes('==an extension of my will=='));
    assert.equal(await page.locator('.ax .pv mark').innerText(), 'an extension of my will');
    await sel('My hands took care of the rest'); await tap('.ax .tb .pl'); await page.fill('.ax .pick input', 'true work is play'); await tap('.ax .pick .res button >> nth=0');
    assert.ok((await page.inputValue('.ax textarea')).includes('[My hands took care of the rest](piece:true-work-is-play)'));
    await sel('simply became'); await tap('.ax .tb button:nth-child(3)'); await page.fill('.ax .pick input', 'example.com/a'); await tap('.ax .pick button[type=submit]');
    assert.ok((await page.inputValue('.ax textarea')).includes('[simply became](https://example.com/a)'));
    // a picture: picked, put at the cursor, shown in the preview, and saved with the text
    await page.evaluate(() => { const t = document.querySelector('.ax textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.dispatchEvent(new Event('select')); });
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), tap('.ax .tb button:nth-child(4)')]);
    await fc.setFiles({ name: 'Test Shot 1.PNG', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction(() => /!\[\]\(img\/test-shot-1\.png\)\s*$/.test(document.querySelector('.ax textarea').value));
    assert.ok((await page.locator('.ax .pv img').getAttribute('src')).startsWith('blob:'));
    await page.waitForTimeout(300); await shot('edit-piece');
    const before = repo.head('main');
    await tap('.ax .save .go'); await page.waitForSelector('.essay .body mark', { timeout: 15000 });
    assert.deepEqual(repo.changedPaths(repo.head('main')).sort(), ['blawg/data/pieces.json', 'blawg/img/test-shot-1.png', 'blawg/pieces/' + ID + '.md', 'blawg/read/' + ID + '.html']);
    assert.ok(repo.read('main', 'blawg/img/test-shot-1.png').length > 60);
    assert.equal(await page.locator('.essay .body img[src="img/test-shot-1.png"]').count(), 1);
    // the essay: its pictures open large; a piece with a preview picture shows it small on its row
    await page.click('.essay .body img'); await page.waitForSelector('#lbox .x'); await page.keyboard.press('Escape'); await page.waitForSelector('#lbox', { state: 'detached' });
    assert.equal(JSON.parse(repo.readText('main', 'blawg/data/pieces.json')).find((x) => x.id === ID).img, 'blawg/img/test-shot-1.png', 'the first picture became the preview picture');
    assert.equal(repo.commitsAfter('main', before).length, 1);
    assert.ok(repo.readText('main', 'blawg/pieces/' + ID + '.md').includes('==an extension of my will=='));
    // the same save rewrote the plain pages
    assert.ok(repo.readText('main', 'blawg/read/' + ID + '.html').includes('<mark>an extension of my will</mark>'));
    assert.ok(repo.readText('main', 'blawg/index.html').includes('<!--plain:start--><div id="plain"'));
    assert.equal(await page.locator('.essay .body a.xl').count(), 1);
    await page.waitForTimeout(400); await shot('essay-after');
    // a new piece, made live, shows in its section and adds one to the count
    await page.goto(BASE + '#e=@new:make'); await page.waitForSelector('.ax textarea');
    await page.fill('.ax input[type=text] >> nth=0', 'A test piece'); await page.fill('.ax textarea', 'Hello.'); await page.selectOption('.ax select >> nth=1', 'live');
    await tap('.ax .save .go'); await page.waitForSelector('.essay h1', { timeout: 15000 });
    assert.equal(await page.locator('.essay h1').innerText(), 'A test piece');
    await page.goto(BASE); await page.waitForSelector('.snav .sb');
    assert.ok((await page.locator('.snav .sb[title="What I make and how"] em').innerText()).startsWith(MAKE + 1 + ' piece'));
    // sign out: back to a visitor
    await page.click('.adm-pill button'); await page.waitForSelector('.snav .sb');
    assert.equal(await page.locator('.adm-pill, .go2.adm').count(), 0);
    assert.deepEqual(errs, []);
    console.log(`ok ${ENGINE} ${name}`);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
