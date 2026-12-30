/* The index lives in the reader. Only expanded entries incur Markdown and media work. */
(function () {
  'use strict';
  var sections = ['Recommendations & Favorites', 'Answers & Guides', 'Case Studies', 'Ideas & Arguments',
    'Thought Experiments', 'Experiments & Discoveries', 'Critiques & Reactions'];
  var cache, preview, current;
  var inEditor = window.parent !== window && /[?&]inv-preview=1(?:&|$)/.test(location.search);
  function source() {
    if (inEditor) {
      if (preview) return Promise.resolve(preview.page);
      return new Promise(function (resolve) {
        function receive(e) {
          if (e.origin !== location.origin || e.source !== window.parent || !e.data || e.data.type !== 'blawg:investigations') return;
          window.removeEventListener('message', receive);
          preview = e.data; resolve(preview.page);
        }
        window.addEventListener('message', receive);
        window.parent.postMessage({ type: 'blawg:ready' }, location.origin);
      });
    }
    if (cache) return Promise.resolve(cache);
    var path = 'data/investigations.json';
    var req = window.BlawgFetch ? window.BlawgFetch(path).then(JSON.parse) :
      fetch(path, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw Error(); return r.json(); });
    return req.then(function (page) { cache = page; return page; });
  }
  function videoKey(url) {
    try {
      var u = new URL(url), key;
      if (u.protocol !== 'https:') return '';
      if (u.hostname === 'youtu.be') key = u.pathname.slice(1).replace(/\/$/, '');
      else if (/^(www\.|m\.)?youtube\.com$/.test(u.hostname) || u.hostname === 'www.youtube-nocookie.com')
        key = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.replace(/^\/(embed|shorts|live)\//, '').replace(/\/$/,'');
      return /^[\w-]{11}$/.test(key || '') ? key : '';
    } catch (e) { return ''; }
  }
  function direct(id) { return '#entries&entry=' + encodeURIComponent(id); }
  function leave() { if (current) current.dispose(); current = null; }
  function pause() { if (current) current.pause(); }
  function snapshot() { if (current) return current.snapshot(); }
  function open(view, entry, ui) {
    var h = ui.h, root = h('div', { class: 'inv' });
    view.textContent = ''; view.appendChild(root);
    source().then(function (page) {
      if (root.isConnected) draw(root, page, entry, ui);
    }).catch(function (err) {
      if (!root.isConnected) return;
      console.error('Entries unavailable', err);
      root.appendChild(h('a', { class:'inv-retry', href:'read/investigations.html', text:'Open the plain reading page →' }));
      ui.bind(null);
    });
  }
  function draw(root, page, entry, ui) {
    var h = ui.h, items = [], groups = [], idx = Object.create(null);
    var prev = ui.previous;
    if (prev && entry && prev.entry !== entry) prev = null;
    var state = prev || { expanded: [] };
    var query = window.matchMedia('(min-width: 780px)'), focusView;
    state.folded = state.folded || [];
    state.filteredFolds = state.filteredFolds || [];
    var rows = page.entries.filter(function (r) { return r.state === 'live'; }).sort(function (a,b) { return a.order - b.order; });
    function piece(id) { var ref = ui.piece(id); return ref ? ref + '&from=entries' : null; }
    function md(text) {
      var el = h('div', { class: 'body' });
      el.innerHTML = window.BlawgMD.render(text, { piece: piece });
      if (preview) Array.prototype.forEach.call(el.querySelectorAll('img'), function (img) {
        var p = 'blawg/' + img.getAttribute('src');
        if (preview.images[p]) img.src = preview.images[p];
      });
      el.onclick = function (e) {
        if (e.target.tagName !== 'IMG') return;
        var pics = Array.prototype.slice.call(el.querySelectorAll('img'));
        ui.lightbox(pics.map(function (im) { return { src: im.src, alt: im.alt }; }), pics.indexOf(e.target));
        // A native modal is above the rest of the document, including the image viewer.
        var box = document.getElementById('lbox');
        if (focusView && box) {
          focusView.dialog.appendChild(box);
          box.querySelector('.x').focus();
        }
      };
      return el;
    }
    function external(label, url) {
      return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: label + ' ↗' });
    }
    function body(item, target) {
      var r = item.row, el = target || item.content;
      if (el.firstChild) return;
      if (r.body) el.appendChild(md(r.body));
      var links = h('div', { class: 'inv-links' });
      item.links.forEach(function (x) {
        links.appendChild(h('a', { class:'plink', href: piece(x.id), text:x.label + ' →' }));
      });
      if (item.key) {
        var play = h('button', { type: 'button', text: '▷ Play video essay' });
        play.onclick = function () {
          var frame = h('iframe', { title: r.title, src: 'https://www.youtube-nocookie.com/embed/' + item.key + '?autoplay=1',
            allow: 'autoplay; encrypted-media; picture-in-picture', allowfullscreen: '', referrerpolicy:'strict-origin-when-cross-origin' });
          el.insertBefore(frame, links); play.hidden = true;
        };
        links.appendChild(play); links.appendChild(external('YouTube', r.video));
      }
      if (item.demo) links.appendChild(external('Open demonstration', r.demo));
      if (links.childNodes.length) el.appendChild(links);
      var tail = h('div', { class: 'inv-tail' });
      var tags = h('div', { class:'inv-tags' });
      (r.tags || []).forEach(function (tag) {
        var button = h('button', { type:'button', class:'inv-tag', text:'#' + tag, 'aria-label':'Filter all writing by ' + tag });
        button.onclick = function () { if (focusView) focusView.close(); ui.tools.tag(tag); };
        tags.appendChild(button);
      });
      if (tags.firstChild) tail.appendChild(tags);
      var copy = h('a', { href: direct(r.id), text:'Copy link', 'aria-label': 'Copy link to ' + r.title });
      copy.onclick = function (ev) {
        if (ev.ctrlKey || ev.metaKey || !navigator.clipboard) return;
        ev.preventDefault();
        var url = new URL('./' + direct(r.id), location.href).href;
        navigator.clipboard.writeText(url).then(function () {
          copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy link'; }, 1800);
        }, function () { window.prompt('Link to this entry', url); });
      };
      var reply = h('a', { class:'inv-reply', text:'Email Waleed', href:'mailto:waleedraza1211@gmail.com?subject=' +
        encodeURIComponent('Entries · ' + r.title.replace(/[\r\n]+/g, ' ')) });
      tail.appendChild(reply); tail.appendChild(copy);
      if (!target) {
        var widen = h('button', { type:'button', class:'inv-widen', text:'Expand', 'aria-haspopup':'dialog', 'aria-label':'Expand ' + r.title + ' in reading view' });
        widen.onclick = function () { widenEntry(item, widen); };
        tail.appendChild(widen);
      }
      el.appendChild(tail);
    }
    function stopVideo(item) {
      if (!item.content) return;
      var video = item.content.querySelector('iframe');
      if (video) {
        video.remove();
        item.content.querySelector('.inv-links button').hidden = false;
      }
    }
    function widenEntry(item, button) {
      stopVideo(item);
      var top = window.scrollY;
      var close = h('button', { type:'button', class:'inv-close', text:'Close ×', autofocus:'' });
      var title = h('h2', { id:'entry-focus-title', text:item.row.title });
      var content = h('div', { class:'inv-content' });
      var dialog = h('dialog', { class:'inv-focus', 'aria-labelledby':title.id }, [
        h('div', { class:'inv-focus-bar' }, [h('span', { text:item.row.section }), close]), title, content
      ]);
      function dismiss() {
        if (!dialog.open) return;
        var imageClose = dialog.querySelector('#lbox .x');
        if (imageClose) imageClose.click();
        dialog.close(); dialog.remove(); focusView = null;
        if (button.isConnected) {
          button.focus({ preventScroll:true });
          window.scrollTo(0, top);
        }
      }
      close.onclick = dismiss;
      dialog.oncancel = function (e) { e.preventDefault(); dismiss(); };
      dialog.onkeydown = function (e) {
        if (e.key === 'Escape' && dialog.querySelector('#lbox')) e.preventDefault();
      };
      dialog.onclick = function (e) {
        if (e.target.closest('a[href^="#p="]') && !e.ctrlKey && !e.metaKey) dismiss();
        if (e.target !== dialog) return;
        var b = dialog.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dismiss();
      };
      body(item, content); root.appendChild(dialog);
      focusView = { dialog:dialog, close:dismiss };
      dialog.showModal();
    }
    function save() {
      state.entry = entry;
      state.expanded = items.filter(function (x) { return x.node.open; }).map(function (x) { return x.row.id; });
      return state;
    }
    function remember() {
      if (root.isConnected && !root.parentNode.hidden) ui.remember();
    }
    function pauseAll() {
      if (focusView) focusView.close();
      items.forEach(stopVideo);
    }
    current = { snapshot:save, pause:pauseAll, dispose:function () {
      query.removeListener(layout);
      pauseAll();
    } };
    var main = h('div', { class: 'inv-column' });
    root.appendChild(main);
    var note = h('div', { class:'entry-intro' });
    main.appendChild(note);
    if (ui.admin) main.appendChild(h('a', { href:'edit.html#investigations', text:'Edit Entries ↗' }));
    if (page.intro) {
      var intro = md(page.intro);
      note.appendChild(intro);
      if (intro.children.length > 1) {
        var more = h('button', { type:'button', class:'inv-more' });
        function showIntro() {
          intro.classList.toggle('inv-short', !state.full);
          more.setAttribute('aria-expanded', state.full ? 'true' : 'false');
          more.textContent = state.full ? 'Show less ↑' : 'Read full introduction ↓';
        }
        more.onclick = function () { state.full = !state.full; showIntro(); remember(); };
        showIntro(); note.appendChild(more);
      }
    }
    if (rows.some(function (r) { return !!videoKey(r.video); })) main.appendChild(external('Wuddha1881', 'https://www.youtube.com/@Wuddha1881'));
    var columns = h('div', { class:'inv-columns' });
    var stacks = [h('div', { class:'inv-stack' }), h('div', { class:'inv-stack' })];
    columns.appendChild(stacks[0]); columns.appendChild(stacks[1]); main.appendChild(columns);
    var folded;
    function fold(group, closed) {
      group.list.hidden = closed;
      group.toggle.setAttribute('aria-expanded', String(!closed));
      if (closed) group.items.forEach(stopVideo);
    }
    sections.forEach(function (s, index) {
      var list = h('div', { class:'inv-titles', id:'entry-titles-' + index });
      var toggle = h('button', { type:'button', class:'inv-heading', 'aria-controls':list.id, text:s });
      var box = h('section', { class:'inv-group' }, [h('h3', {}, [toggle]), list]);
      var group = { name:s, box:box, list:list, toggle:toggle, items:[] };
      groups.push(group);
      toggle.onclick = function () {
        if (list.hidden) folded.splice(folded.indexOf(s), 1);
        else folded.push(s);
        fold(group, !list.hidden); remember();
      };
      rows.forEach(function (r) {
        if (s !== r.section) return;
        var links = r.links.filter(function (x) { return !!piece(x.id); });
        // A title can be the entire question. It has no disclosure, actions or fake target.
        var content = r.question ? null : h('div', { class:'inv-content' });
        var node = r.question ? h('p', { id:'inv-' + r.id, class:'inv-question', text:r.title }) :
          h('details', { id:'inv-' + r.id }, [h('summary', {}, [h('span', { text:r.title })]), content]);
        var item = { row:r, node:node, content:content, key:videoKey(r.video), links:links, demo:/^https:\/\/[^/\s]/.test(r.demo),
          text:[r.title, r.body, links.map(function (x) { return x.label; }).join(' ')].join(' ') };
        idx[r.id] = item; items.push(item); group.items.push(item); list.appendChild(node);
        if (r.question) return;
        if ((entry === r.id && !prev) || state.expanded.indexOf(r.id) !== -1) { node.open = true; body(item); }
        node.ontoggle = function () {
          if (node.open) body(item);
          else stopVideo(item);
          remember();
        };
      });
    });
    // Two independent stacks keep an expanding entry from moving its neighbour.
    // On narrow screens, use the canonical order for both reading and keyboard navigation.
    function layout() {
      var n = 0, counts = [0, 0];
      groups.forEach(function (g) {
        var col = query.matches ? n % 2 : 0;
        if (!g.box.hidden) n++;
        var stack = stacks[col], before = stack.children[counts[col]++] || null;
        if (before === g.box) return;
        if (stack.moveBefore && g.box.isConnected) stack.moveBefore(g.box, before);
        else stack.insertBefore(g.box, before);
      });
      stacks[1].hidden = n < 2 || !query.matches;
      columns.classList.toggle('inv-single', stacks[1].hidden);
    }
    function apply() {
      var types = ui.tools.types(), filtered = ui.tools.filtered(), total = 0;
      var key = ui.tools.filterKey();
      if (key !== state.filterKey) {
        state.filteredFolds = [];
        state.filterKey = key;
      }
      folded = filtered ? state.filteredFolds : state.folded;
      note.hidden = !page.intro || filtered;
      groups.forEach(function (group) {
        var show = !types.length || types.indexOf(group.name) !== -1;
        var count = 0;
        group.items.forEach(function (item) {
          item.node.hidden = !show || !ui.tools.matches(item.text, item.row.tags);
          if (item.node.hidden) stopVideo(item);
          else count++;
        });
        group.box.hidden = !count;
        fold(group, folded.indexOf(group.name) !== -1);
        total += count;
      });
      layout();
      return total;
    }
    if (entry && !idx[entry]) main.insertBefore(h('p', { class:'inv-empty', text:'That entry is unavailable.' }), main.firstChild);
    if (!prev && entry && idx[entry]) document.title = idx[entry].row.title + ' · Entries';
    query.addListener(layout);
    ui.tools.register(rows);
    ui.bind(apply);
  }
  window.BlawgInvestigations = { sections: sections.slice(), open: open, leave: leave, pause: pause, snapshot: snapshot };
})();
