/* Editing inside the reader. Nothing here runs for a visitor: it wakes up only at #edit, or in a tab that is already signed in.
   Sign-in is a GitHub token, kept in this tab only (sessionStorage) and sent only to api.github.com.
   Saving reuses the editor's own model and GitHub code (blawg/editor/), so the files it writes are the same as edit.html's:
   one commit to main, only paths under blawg/.
   What can be edited: a piece (#e=<id>), a new piece in a section (#e=@new:<groupId>), the blog intro (#e=@site),
   a section's intro (#e=@g:<groupId>, kept in blawg/data/sections.json; the editor page's site tab edits the same text). */
(function () {
  'use strict';
  var KEY = 'blawg.admin', OWNER = 'WaleedaRaza', REPO = 'waleedaraza.github.io', BRANCH = 'main', API = 'https://api.github.com';
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }, del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} } };
  var T = null, saved = ss.get(KEY);
  function api(path, raw, tok) { return fetch(API + '/repos/' + OWNER + '/' + REPO + path, { headers: { Authorization: 'Bearer ' + (tok || T), Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store' }); }
  function plain(rel) { return fetch(rel, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(rel + ' ' + r.status); return r.text(); }); }
  function signOut() { ss.del(KEY); Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf(KEY + '.') === 0) ss.del(k); }); location.hash = ''; location.reload(); }
  /* signed in: the reader reads its files from GitHub at main, so a save shows at once (the public site catches up in about a minute) */
  function readMain(rel) { return api('/contents/blawg/' + rel + '?ref=' + BRANCH, true).then(function (r) {
    if (r.status === 401) { ss.del(KEY); throw new Error('token refused'); } if (r.status === 404) throw new Error(rel + ' 404'); if (!r.ok) return plain(rel); return r.text(); }, function () { return plain(rel); }); };

  var CSS = '.adm-pill{position:fixed;right:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:45;display:flex;align-items:center;gap:10px;padding:7px 8px 7px 12px;background:#0b0b12;border:1px solid var(--orange);font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--orange)}' +
    '.adm-pill button,.adm-pill a{height:30px;padding:0 10px;border:1px solid var(--line2);color:var(--ink2);font:11px var(--mono);text-transform:uppercase;letter-spacing:.06em}.adm-pill button:hover,.adm-pill a:hover{border-color:var(--orange);color:var(--orange)}' +
    '.adm-pill a{display:inline-flex;align-items:center;text-decoration:none}' +
    'body:has(.ax .save) .adm-pill{bottom:calc(74px + env(safe-area-inset-bottom))}' +
    '.go2.adm{border-style:dashed;border-color:var(--orange);color:var(--orange);margin:4px 0 6px}' +
    '.ax{max-width:1180px;margin:0 auto;padding:18px max(16px,env(safe-area-inset-left)) 120px}.ax h1{font:700 26px/1.15 var(--sans);margin:4px 0 14px}' +
    '.ax label{display:grid;gap:5px;font:500 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink2);margin:0 0 12px}' +
    '.ax input,.ax select,.ax textarea{width:100%;background:#000;border:1px solid var(--line2);color:var(--ink);padding:10px 12px;font:16px/1.4 var(--sans);border-radius:0;-webkit-appearance:none;appearance:none;letter-spacing:0;text-transform:none}' +
    '.ax input:focus,.ax select:focus,.ax textarea:focus{outline:none;border-color:var(--orange)}' +
    '.ax textarea{font:17px/1.55 var(--serif);min-height:300px;resize:vertical;display:block}' +
    '.ax .two{display:grid;gap:0 14px}@media(min-width:700px){.ax .two{grid-template-columns:1fr 1fr}}' +
    '.ax .cols{display:grid;gap:16px}@media(min-width:1000px){.ax .cols{grid-template-columns:1fr 1fr;align-items:start}}' +
    '.ax .tb{position:sticky;top:59px;z-index:5;display:flex;flex-wrap:wrap;gap:6px;padding:8px 0;background:#000}' +
    '.ax .tb button{height:40px;padding:0 12px;border:1px solid var(--line2);background:var(--card);font:600 13px var(--sans);color:var(--ink)}.ax .tb button:hover{border-color:var(--orange);color:var(--orange)}' +
    '.ax .tb .hl{background:rgba(255,107,53,.3);border-color:var(--orange)}.ax .tb .pl{color:#6ff0d4;border-color:var(--teal)}' +
    '.ax .pick{border:1px solid var(--teal);background:#07070c;padding:10px;margin:0 0 10px;display:grid;gap:8px}.ax .pick .res{max-height:240px;overflow:auto;display:grid}' +
    '.ax .pick .res button{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line);font:15px/1.3 var(--sans)}.ax .pick .res button:hover{background:#10101a;color:var(--teal)}.ax .pick .res small{font:10.5px var(--mono);color:var(--ink3);margin-left:8px;text-transform:uppercase}' +
    '.ax .pick .row{display:flex;gap:8px}.ax .pick .row button{flex:none;height:44px;padding:0 14px;border:1px solid var(--line2);font:600 12px var(--mono);text-transform:uppercase}' +
    '.ax .pvl{font:500 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink2);margin:0 0 5px}.ax .pv{border:1px solid var(--line);padding:14px 16px;min-height:120px;font-size:18px}.ax .pv>:first-child{margin-top:0}' +
    '.ax .hint{font:12px/1.45 var(--mono);color:var(--ink3);margin:6px 0 0}.ax .sel{color:var(--teal)}' +
    '.ax .save{position:fixed;left:0;right:0;bottom:0;z-index:46;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px max(16px,env(safe-area-inset-left)) max(10px,env(safe-area-inset-bottom));background:rgba(0,0,0,.94);border-top:1px solid var(--orange)}' +
    '.ax .save .msg{font:12px/1.4 var(--mono);color:var(--ink2);flex:1;min-width:160px}.ax .save .msg.err{color:#ff7a7a}.ax .save .msg.ok{color:var(--teal)}' +
    '.ax .save button:disabled{opacity:.5}' +
    '.adm-un{margin-top:20px;border-top:1px dashed var(--orange);padding-top:10px}.adm-un .lb{font:500 11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--orange);margin-bottom:6px}' +
    '.adm-un a.r{display:flex;gap:10px;align-items:baseline;padding:8px 4px;border-bottom:1px solid var(--line);color:var(--ink2);font:15px/1.3 var(--sans)}.adm-un a.r:hover{color:var(--orange)}.adm-un a.r small{margin-left:auto;font:10.5px var(--mono);color:var(--ink3);text-transform:uppercase;flex:none}';
  function css() { if (document.getElementById('adm-css')) return; var s = document.createElement('style'); s.id = 'adm-css'; s.textContent = CSS; document.head.appendChild(s); }
  function pill() { if (!T || document.querySelector('.adm-pill')) return; css(); var d = document.createElement('div'); d.className = 'adm-pill'; d.appendChild(document.createTextNode('Editing on')); var o = document.createElement('a'); o.href = 'edit.html#operator'; o.textContent = 'Operator'; o.title = 'Say what to change and review the result (opens the editor page)'; d.appendChild(o); var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Sign out'; b.onclick = signOut; d.appendChild(b); document.body.appendChild(d); }
  function requireOwner(token) {
    return mods().then(function (modules) {
      return new modules[0].GitHub({ token: token, owner: OWNER, repo: REPO }).requireOwner();
    });
  }

  function signIn(V, m, h) { css();
    var inp = h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'github_pat_… or ghp_…', 'aria-label': 'GitHub token' }), msg = h('p', { class: 'hint' }), go = h('button', { class: 'go', type: 'submit', text: 'Sign in' });
    var f = h('form', { class: 'ax', style: 'max-width:560px' }, [h('div', { class: 'eyebrow', text: 'Blawg · owner only' }), h('h1', { text: 'Edit the blawg' }),
      h('label', null, ['GitHub token', inp]), go, msg,
      h('p', { class: 'hint', text: 'The same token the editor page uses (it needs write access to ' + OWNER + '/' + REPO + '). It stays in this tab only, is sent only to GitHub, and is forgotten when the tab closes or you sign out.' })]);
    f.onsubmit = function (e) { e.preventDefault(); var t = inp.value.trim(); if (!t) return; go.disabled = true; msg.textContent = 'Checking with GitHub…';
      requireOwner(t).then(function () {
        ss.set(KEY, t); location.hash = m.e ? 'e=' + encodeURIComponent(m.e) : ''; location.reload();
      }).catch(function (er) { go.disabled = false; msg.textContent = er && er.message && !/Failed to fetch|Load failed/.test(er.message) ? er.message : 'Could not reach GitHub. Check the connection and try again.'; }); };
    V.appendChild(f); setTimeout(function () { inp.focus(); }, 50); window.scrollTo(0, 0); document.title = 'Edit · Blawg'; }

  var MODS = null;
  function mods() { if (!MODS) MODS = Promise.all([import(new URL('editor/github.js', document.baseURI).href), import(new URL('editor/model.js', document.baseURI).href), import(new URL('editor/images.js', document.baseURI).href)]); return MODS; }
  /* the repo as it is right now on main, as the editor's document */
  function snapshot() { return mods().then(function (M) { var GH = M[0], MD = M[1], gh = new GH.GitHub({ token: T, owner: OWNER, repo: REPO });
    return GH.loadSnapshot(gh, BRANCH).then(function (snap) { if (!snap) throw new Error('Branch ' + BRANCH + ' is missing.');
      var doc = MD.docFromFiles({ groups: snap.json.groups, pieces: snap.json.pieces, connections: snap.json.connections, art: snap.json.art, site: snap.json.site, sections: snap.json.sections, featured: snap.json.featured, investigations: snap.json.investigations, bodies: snap.bodies });
      return { GH: GH, MD: MD, IM: M[2], gh: gh, snap: snap, doc: doc }; }); }); }

  function editor(V, target, ctx) { css(); var h = ctx.h, BMD = ctx.BMD;
    var kind = target === '@site' ? 'site' : /^@g:/.test(target) ? 'sec' : /^@new:/.test(target) ? 'new' : 'piece', arg = target.replace(/^@(g|new):/, '');
    var root = h('div', { class: 'ax' }), load = h('p', { class: 'slot', text: 'Loading the latest from GitHub…' }); root.appendChild(load); V.appendChild(root); window.scrollTo(0, 0); document.title = 'Edit · Blawg';
    var alive = function () { return document.body.contains(root); };
    snapshot().then(function (S) { if (!alive()) return; var doc = S.doc, MD = S.MD, p = null, g = null, back = '', label = '';
      if (kind === 'piece') { p = MD.piece(doc, target); if (!p) { load.textContent = 'No piece has the id "' + target + '".'; return; } if (p.locked) { load.textContent = 'This piece is locked. Edit it on the editor page.'; return; } label = p.title; back = MD.isPieceVisible(doc, p) ? 'p=' + p.id : (p.group ? 'g=' + p.group : ''); }
      if (kind === 'sec' || (kind === 'new' && arg && arg !== '@core')) { g = MD.group(doc, arg); if (!g) { load.textContent = 'No section has the id "' + arg + '".'; return; } back = 'g=' + g.id; label = kind === 'sec' ? g.name + ' (intro)' : 'New piece'; }
      if (kind === 'site') label = 'Blog intro';
      var DK = KEY + '.draft.' + target, start = kind === 'site' ? doc.site.intro : kind === 'sec' ? (g.intro || '') : kind === 'piece' ? p.bodyText : '';
      var kept = ss.get(DK), text0 = kept != null ? kept : start;
      root.removeChild(load);
      root.appendChild(h('div', { class: 'eyebrow', text: 'Editing · saves straight to the site' }));
      root.appendChild(h('h1', { text: kind === 'site' ? 'The blog intro (Home)' : kind === 'sec' ? 'Intro for "' + g.name + '"' : kind === 'new' ? (g ? 'New piece in "' + g.name + '"' : 'New piece') : p.title }));
      var fT, fD, fG, fS;
      if (kind === 'piece' || kind === 'new') {
        fT = h('input', { type: 'text', value: p ? p.title : '', placeholder: 'Title' }); fD = h('input', { type: 'text', value: p ? p.desc : '', placeholder: 'One line under the title' });
        fG = h('select'); fG.appendChild(h('option', { value: '', text: 'No section' }));
        doc.groups.forEach(function (x) { fG.appendChild(h('option', { value: x.id, text: x.name + (x.hidden ? ' (hidden section)' : '') })); });
        fG.value = (p ? p.group : g && g.id) || '';
        fS = h('select'); [['draft', 'Hidden (not on the site yet)'], ['live', 'Live (on the site)']].forEach(function (x) { var o = h('option', { value: x[0], text: x[1] }); if ((p && p.state === 'live') === (x[0] === 'live')) o.selected = true; fS.appendChild(o); });
        root.appendChild(h('label', null, ['Title', fT])); root.appendChild(h('label', null, ['Line under the title', fD]));
        root.appendChild(h('div', { class: 'two' }, [h('label', null, ['Section', fG]), h('label', null, ['Shown?', fS])])); }
      var ta = h('textarea', { spellcheck: 'true', 'aria-label': 'The text' }), pv = h('div', { class: 'body pv' }), status = h('p', { class: 'hint' }), pick = h('div');
      ta.value = text0;
      var a = text0.length, b = text0.length;   /* the selection the buttons act on: kept here because a phone drops it when a button is tapped */
      function keep() { a = ta.selectionStart; b = ta.selectionEnd; said(); }
      function said() { var s = ta.value.slice(a, b); status.textContent = ''; if (s.trim()) { status.appendChild(document.createTextNode('Selected: ')); status.appendChild(h('span', { class: 'sel', text: '“' + (s.length > 70 ? s.slice(0, 67) + '…' : s) + '”' })); } else status.textContent = 'Select words in the text (or in the preview), then tap a button.'; }
      ['select', 'keyup', 'mouseup', 'touchend', 'input', 'blur'].forEach(function (ev) { ta.addEventListener(ev, function () { if (document.activeElement === ta || ev === 'blur') keep(); }); });
      function put(s, e, str, selA, selB) { ta.focus(); ta.setRangeText(str, s, e, 'end'); if (selA != null) ta.setSelectionRange(selA, selB); a = ta.selectionStart; b = ta.selectionEnd; changed(); said(); }
      function wrap(pre, post, ph) { var s = ta.value.slice(a, b);
        if (s && ta.value.slice(a - pre.length, a) === pre && ta.value.slice(b, b + post.length) === post) { put(a - pre.length, b + post.length, s, a - pre.length, b - pre.length); return; }   /* tapped again: take it off */
        var lead = (s.match(/^\s*/) || [''])[0], tail = (s.match(/\s*$/) || [''])[0], core = s.slice(lead.length, s.length - tail.length) || ph, st = a + lead.length + pre.length;
        put(a, b, lead + pre + core + post + tail, st, st + core.length); }
      function linePrefix(pre) { var ls = ta.value.lastIndexOf('\n', a - 1) + 1; if (ta.value.slice(ls, ls + pre.length) === pre) put(ls, ls + pre.length, ''); else put(ls, ls, pre); }
      function closePick() { pick.textContent = ''; pick.className = ''; }
      function link(url, words) { var s = ta.value.slice(a, b).trim() || words, lead = ta.value.slice(a, b).match(/^\s*/)[0], st = a + lead.length + 1; put(a, b, lead + '[' + s + '](' + url + ')' + (ta.value.slice(a, b).match(/\s+$/) || [''])[0], st, st + s.length); closePick(); }
      function pickPiece() { closePick(); pick.className = 'pick'; var q = h('input', { type: 'search', placeholder: 'find the piece to link to', 'aria-label': 'Find a piece' }), res = h('div', { class: 'res' }), x = h('button', { type: 'button', text: 'Cancel' }); x.onclick = closePick;
        function fill() { res.textContent = ''; var n = q.value.trim().toLowerCase(), hits = doc.pieces.filter(function (o) { return (!p || o.id !== p.id) && (!n || (o.title + ' ' + o.desc).toLowerCase().indexOf(n) >= 0); }).slice(0, 40);
          hits.forEach(function (o) { var r = h('button', { type: 'button' }, [o.title, h('small', { text: MD.isPieceVisible(doc, o) ? 'live' : 'not out yet' })]); r.onclick = function () { link('piece:' + o.id, o.title); }; res.appendChild(r); });
          if (!hits.length) res.appendChild(h('p', { class: 'hint', text: 'No piece matches.' })); }
        q.oninput = fill; fill(); pick.appendChild(h('div', { class: 'row' }, [q, x])); pick.appendChild(res); q.focus(); }
      function pickUrl() { closePick(); pick.className = 'pick'; var q = h('input', { type: 'text', inputmode: 'url', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://…', 'aria-label': 'Web address', autocapitalize: 'off' }), ok = h('button', { type: 'submit', text: 'Add link' }), x = h('button', { type: 'button', text: 'Cancel' }); x.onclick = closePick;
        var f = h('form', { class: 'row' }, [q, ok, x]); f.onsubmit = function (e) { e.preventDefault(); var u = q.value.trim(); if (!u) return; if (!/^(https?:\/\/|mailto:|\/|#)/i.test(u)) u = 'https://' + u; link(u.replace(/\s/g, '%20').replace(/\)/g, '%29'), 'link'); }; pick.appendChild(f); q.focus(); }
      /* a picture: picked here, shrunk to fit the site's limits, put where the cursor is, and saved with the text */
      var PICS = {};   /* repo path -> { bytes, url } for pictures picked in this sitting */
      /* one or many pictures: from the button, dropped on the text, or pasted. Each lands where the cursor is. */
      function addImages(list) { var files = Array.prototype.filter.call(list || [], function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png)$/i.test(f.name); }); if (!files.length) return;
        status.textContent = files.length > 1 ? 'Preparing ' + files.length + ' pictures…' : 'Preparing the picture…'; var added = [], failed = [], kb = 0;
        files.reduce(function (chain, file) { return chain.then(function () { return S.IM.prepareImage(file).then(function (img) {
          var name = S.IM.imageName(file.name && !/^image\.(png|jpe?g)$/i.test(file.name) ? file.name : 'picture', img.mime), base = name.replace(/\.[a-z]+$/, ''), ext = name.split('.').pop(), path = 'blawg/img/' + name, n = 2;
          while (S.snap.files.indexOf(path) >= 0 || PICS[path]) path = 'blawg/img/' + base + '-' + (n++) + '.' + ext;
          PICS[path] = { bytes: img.bytes, url: URL.createObjectURL(new Blob([img.bytes], { type: img.mime })) }; added.push(path); kb += Math.round(img.bytes.length / 1024);
        }).catch(function (er) { failed.push((file.name || 'a picture') + ': ' + (er && er.message ? er.message : 'could not be used')); }); }); }, Promise.resolve()).then(function () {
          if (added.length) { var alt = added.length === 1 ? ta.value.slice(a, b).replace(/[\[\]\n]/g, ' ').trim() : '', before = ta.value.slice(0, a), after = ta.value.slice(b);
            var pre = !before || /\n\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n', post = !after || /^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
            put(a, b, pre + added.map(function (x) { return '![' + alt + '](' + x.slice(6) + ')'; }).join('\n\n') + post); }
          status.textContent = failed.length ? failed.join(' · ') : (added.length === 1 ? 'Picture added (' + kb + ' KB). It is saved when you save.' : added.length + ' pictures added (' + kb + ' KB). They are saved when you save. Cut and paste a line to move one.'); }); }
      function pickImage() { closePick(); var inp = h('input', { type: 'file', accept: '.jpg,.jpeg,.png,image/jpeg,image/png' }); inp.multiple = true;
        inp.onchange = function () { addImages(inp.files); }; inp.click(); }
      ta.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) e.preventDefault(); });
      ta.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files; if (f && f.length) { e.preventDefault(); keep(); addImages(f); } });
      ta.addEventListener('paste', function (e) { var f = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (x) { return /^image\//.test(x.type); }); if (f.length) { e.preventDefault(); keep(); addImages(f); } });
      /* a starter table at the cursor, on lines of its own; it is edited as text */
      function insTable() { var before = ta.value.slice(0, a), after = ta.value.slice(b), pre = !before || /\n\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n', post = !after || /^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
        put(a, b, pre + '| Column | Column |\n|---|---|\n| cell | cell |\n| cell | cell |' + post); status.textContent = 'Table added. Each line is a row; | separates the cells; keep the |---|---| line second.'; }
      var tb = h('div', { class: 'tb' });
      [['Highlight', 'hl', function () { wrap('==', '==', 'highlight'); }], ['Link to a piece', 'pl', pickPiece], ['Web link', '', pickUrl], ['Image', '', pickImage], ['Table', '', insTable], ['Bold', '', function () { wrap('**', '**', 'bold'); }], ['Italic', '', function () { wrap('*', '*', 'italic'); }], ['Heading', '', function () { linePrefix('## '); }], ['Quote', '', function () { linePrefix('> '); }]]
        .forEach(function (x) { var bt = h('button', { type: 'button', class: x[1], text: x[0] }); bt.addEventListener('mousedown', function (e) { e.preventDefault(); }); bt.onclick = x[2]; tb.appendChild(bt); });
      var PO = { piece: function (id) { return MD.isPieceVisible(doc, MD.piece(doc, id)) ? '#' : null; }, ghost: function (id) { return !!MD.piece(doc, id); }, flag: true };
      function grow() { ta.style.height = 'auto'; ta.style.height = Math.max(300, ta.scrollHeight + 4) + 'px'; }
      function changed() { pv.innerHTML = BMD.render(ta.value, PO); Array.prototype.forEach.call(pv.querySelectorAll('img'), function (im) { var k = PICS['blawg/' + im.getAttribute('src')]; if (k) im.src = k.url; }); if (ta.value !== start) ss.set(DK, ta.value); else ss.del(DK); grow(); dirty = true; }
      ta.addEventListener('input', changed);
      pv.addEventListener('click', function (e) { if (e.target.closest('a')) e.preventDefault(); });
      /* select words in the preview: when that passage is in the text once, the buttons act on it there */
      function fromPreview() { var sel = window.getSelection && window.getSelection(); if (!sel || sel.isCollapsed || !pv.contains(sel.anchorNode)) return; var s = String(sel).replace(/\s+/g, ' ').trim(); if (s.length < 2) return;
        var i = ta.value.indexOf(s); if (i < 0 || ta.value.indexOf(s, i + 1) >= 0) { status.textContent = i < 0 ? 'That passage crosses a link or other formatting: select it in the text box instead.' : 'Those words are in the text more than once: select them in the text box instead.'; return; }
        a = i; b = i + s.length; said(); }
      pv.addEventListener('mouseup', function () { setTimeout(fromPreview, 0); }); pv.addEventListener('touchend', function () { setTimeout(fromPreview, 250); });
      root.appendChild(tb); root.appendChild(pick); root.appendChild(status);
      root.appendChild(h('div', { class: 'cols' }, [h('div', null, [h('div', { class: 'pvl', text: 'Text' }), ta, h('p', { class: 'hint', text: '==words== is a highlight. A blank line starts a new paragraph.' })]), h('div', null, [h('div', { class: 'pvl', text: 'How it reads' }), pv])]));
      var msg = h('span', { class: 'msg' }), sv = h('button', { class: 'go', type: 'button', text: 'Save to the site' }), cx = h('a', { class: 'go2', href: '#' + back, text: 'Cancel' });
      root.appendChild(h('div', { class: 'save' }, [sv, cx, msg]));
      var dirty = false; changed(); dirty = kept != null && kept !== start; said();
      if (dirty) { msg.textContent = 'Restored what you were typing (not saved yet).'; }
      [fT, fD, fG, fS].forEach(function (f) { if (f) f.addEventListener('input', function () { dirty = true; }); });
      cx.onclick = function (e) { if (dirty && !window.confirm('Leave without saving? What you typed here will be dropped.')) { e.preventDefault(); return; } ss.del(DK); };
      sv.onclick = function () { var body = ta.value.replace(/\s+$/, ''), title = fT ? fT.value.trim() : '', note = function (t, c) { msg.textContent = t; msg.className = 'msg' + (c ? ' ' + c : ''); };
        if (fT && !title) { note('It needs a title.', 'err'); fT.focus(); return; }
        sv.disabled = true; note('Saving…');
        /* always save on top of what is on main right now, so nothing saved elsewhere in the meantime is lost */
        snapshot().then(function (N) { var d = N.doc, M2 = N.MD, before = M2.serialize(d), writes = {}, deletes = [], errs = [], dest = back, pid = null;
          function ap(op) { var r = M2.applyOp(d, op); (r.errors || []).forEach(function (e) { errs.push(e); }); }
          if (kind === 'site') ap({ op: 'update', kind: 'site', set: { intro: body } });
          else if (kind === 'sec') ap({ op: 'update', kind: 'group', id: g.id, set: { intro: body } });
          else { var cur = kind === 'piece' ? M2.piece(d, p.id) : null, st = fS.value;
            if (kind === 'piece' && !cur) errs.push('that piece is gone');
            if (st === 'draft' && cur && cur.state === 'seed' && !body) st = 'seed';
            if (st === 'live' && !body) errs.push('a live piece needs some text');
            pid = cur ? cur.id : M2.uniquePieceId(d, title);
            if (!errs.length) { ap({ op: cur ? 'update' : 'create', kind: 'piece', id: pid, set: { title: title, desc: fD.value.trim(), group: fG.value || null, state: st, body: body } });
              if (!errs.length) M2.linkOps(d, pid, body).forEach(ap); }
            /* a piece with no preview picture takes the first picture of its text, when pictures were added here */
            if (!errs.length && Object.keys(PICS).length) { var now = M2.piece(d, pid), first = M2.textImages(body)[0]; if (now && !now.img && first) { d._knownFiles = (d._knownFiles || N.snap.files).concat(Object.keys(PICS)); ap({ op: 'update', kind: 'piece', id: pid, set: { img: first } }); } }
            var gg = M2.group(d, fG.value); dest = M2.isPieceVisible(d, M2.piece(d, pid)) ? 'p=' + pid : (gg && !gg.hidden ? 'g=' + gg.id : ''); }
          /* pictures in this text: the ones picked here are written with it; one that is nowhere is an error, not a broken picture on the site */
          M2.textImages(body).forEach(function (ip) { if (PICS[ip]) { if (N.snap.files.indexOf(ip) < 0) writes[ip] = PICS[ip].bytes; } else if (N.snap.files.indexOf(ip) < 0) errs.push('the picture ' + ip.slice(6) + ' is not on the site; insert it again'); });
          if (errs.length) throw new Error(errs.join('; '));
          var after = M2.serialize(d); Object.keys(after.text).forEach(function (k) { if (after.text[k] !== before.text[k]) writes[k] = after.text[k]; });
          Object.keys(after.md).forEach(function (id) { if (after.md[id] !== before.md[id] || !N.snap.shas[M2.PATHS.md(id)]) writes[M2.PATHS.md(id)] = after.md[id]; });
          Object.keys(before.md).forEach(function (id) { if (!(id in after.md) && N.snap.shas[M2.PATHS.md(id)]) deletes.push(M2.PATHS.md(id)); });
          if (!Object.keys(writes).length && !deletes.length) return { dest: dest, none: true };
          /* the plain pages (the blog as ordinary HTML) are rewritten in the same commit */
          var plainJob = import('../editor/static.js').then(function (ST) { var ixs = N.snap.shas['blawg/index.html'];
            return (ixs ? N.gh.getText(ixs) : Promise.resolve(null)).then(function (ix) { return ST.staticChanges(ST.staticFiles(after, BMD.render, ix), N.snap.shas); })
              .then(function (st) { Object.keys(st.writes).forEach(function (k) { writes[k] = st.writes[k]; }); st.deletes.forEach(function (k) { deletes.push(k); }); }); });
          return plainJob.then(function () { var check = Object.assign({}, after.text, writes); Object.keys(after.md).forEach(function (id) { check[M2.PATHS.md(id)] = after.md[id]; }); var blocked = M2.privacyCheck(check); if (blocked.length) throw new Error(blocked.join('; ')); return N.GH.commitFiles(N.gh, { branch: BRANCH, head: N.snap.head, baseTree: N.snap.tree, writes: writes, deletes: deletes, message: 'blawg reader: save (' + (kind === 'site' ? 'blog intro' : kind === 'sec' ? 'intro: ' + g.id : pid) + ')' }).then(function () { return { dest: dest }; }); });
        }).then(function (r) { ss.del(DK); dirty = false; note(r.none ? 'Nothing changed.' : 'Saved. The public site shows it in about a minute.', 'ok'); setTimeout(function () { location.hash = r.dest; location.reload(); }, r.none ? 300 : 900);
        }).catch(function (er) { sv.disabled = false; note('Not saved: ' + (er && er.message ? er.message : 'something went wrong') + ' Your text is still here.', 'err'); }); };
      window.addEventListener('beforeunload', function (e) { if (dirty && alive()) { e.preventDefault(); e.returnValue = ''; } });
    }).catch(function (er) { if (!alive()) return; load.textContent = 'Could not load from GitHub: ' + (er && er.message ? er.message : 'unknown error') + (er && er.status === 401 ? ' Sign out and sign in again.' : ''); }); }

  /* under a section's pieces: the ones that are not out yet, and a way to start a new one */
  function sectionExtras(T2, gid, ctx) { var h = ctx.h, rest = ((ctx.RAW && ctx.RAW[1]) || []).filter(function (p) { return p.group === gid && p.state !== 'live'; }).sort(function (x, y) { return x.title.toLowerCase() < y.title.toLowerCase() ? -1 : 1; });
    var box = h('div', { class: 'adm-un' }, [h('div', { class: 'lb', text: 'Only you see this · not out yet (' + rest.length + ')' })]);
    box.appendChild(h('a', { class: 'go2 adm', href: '#e=@new:' + gid, text: '+ New piece here' }));
    rest.forEach(function (p) { box.appendChild(h('a', { class: 'r', href: '#e=' + p.id }, [p.title, h('small', { text: p.body ? 'draft' : 'no text' })])); }); T2.appendChild(box); }

  window.BlawgAdmin = { on: false, page: function (V, m, ctx) { if (!T) { signIn(V, m, ctx.h); return; } pill(); if (m.e) editor(V, m.e, ctx); else { location.hash = ''; } }, sectionExtras: sectionExtras, signOut: signOut };
  if (saved) {
    // The reader waits for its data fetches before constructing admin controls.
    var verified = requireOwner(saved).then(function () {
      T = saved;
      window.BlawgAdmin.on = true;
      pill();
    }, function () { ss.del(KEY); saved = null; });
    window.BlawgFetch = function (rel) {
      return verified.then(function () { return T ? readMain(rel) : plain(rel); });
    };
  }
})();
