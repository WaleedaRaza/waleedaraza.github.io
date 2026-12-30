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
    var state = prev || { expanded: [] };
    var observer, focusView;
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
      };
      return el;
    }
    function external(label, url) {
      return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: label + ' ↗' });
    }
    function copyLink(item, icon) {
      var label = 'Copy link to ' + item.row.title;
      var copy = h('a', { class:'inv-copy', href:direct(item.row.id), title:label, 'aria-label':label });
      if (icon) {
        copy.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14l4-4m-6 1-3 3a4 4 0 0 0 6 6l3-3m2-4 3-3a4 4 0 0 0-6-6l-3 3"/></svg>';
      } else copy.textContent = 'Copy link';
      var original = copy.innerHTML, timer;
      copy.onclick = function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        var url = new URL('./' + direct(item.row.id), location.href).href;
        function manual() { window.prompt('Link to this entry', url); }
        if (!navigator.clipboard || !navigator.clipboard.writeText) return manual();
        navigator.clipboard.writeText(url).then(function () {
          clearTimeout(timer);
          copy.textContent = icon ? '\u2713' : 'Copied';
          copy.setAttribute('aria-label', 'Link copied');
          timer = setTimeout(function () {
            copy.innerHTML = original;
            copy.setAttribute('aria-label', label);
          }, 1800);
        }, manual);
      };
      return copy;
    }
    function attachments(item, el) {
      var r = item.row;
      var links = h('div', { class: 'inv-links' });
      item.links.forEach(function (x) {
        links.appendChild(h('a', { class:'plink', href: piece(x.id), text:x.label + ' →' }));
      });
      if (item.key) {
        var play = h('button', { type:'button', text:/\/shorts\//.test(r.video) ? '\u25b7 Play short' : '\u25b7 Play video essay' });
        play.onclick = function () {
          var frame = h('iframe', { title: r.title, src: 'https://www.youtube-nocookie.com/embed/' + item.key + '?autoplay=1',
            allow: 'autoplay; encrypted-media; picture-in-picture', allowfullscreen: '', referrerpolicy:'strict-origin-when-cross-origin' });
          el.insertBefore(frame, links); play.hidden = true;
        };
        links.appendChild(play); links.appendChild(external('YouTube', r.video));
      }
      if (item.demo) links.appendChild(external('Open demonstration', r.demo));
      if (links.childNodes.length) el.appendChild(links);
    }
    function body(item, el) {
      var row = item.row;
      if (row.body) el.appendChild(md(row.body));
      attachments(item, el);
    }
    function plainClick(ev) {
      return !ev.defaultPrevented && !ev.button && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey;
    }
    function widenEntry(item, fromLink) {
      var choices = visible.filter(function (x) { return x.full; });
      var index = choices.indexOf(item);
      if (index < 0 || focusView) return;
      var pushed = fromLink ? !!(history.state || {}).entryReader : true;
      var back = h('button', {type:'button', class:'inv-close', autofocus:'', text:'← Back', 'aria-label':'Back to Entries'});
      var previous = h('button', {type:'button', class:'inv-prev', 'aria-label':'Previous entry'}, ['←', h('span',{text:' Previous'})]);
      var next = h('button', {type:'button', class:'inv-next', 'aria-label':'Next entry'}, [h('span',{text:'Next '}),'→']);
      var copy = h('span', {class:'inv-copy-slot'});
      var expand = h('button',{type:'button',class:'inv-window','aria-label':'Full window','aria-pressed':'false',title:'Full window',text:'⛶'});
      var crumb = h('div', {class:'inv-crumb'});
      var title = h('h2', {id:'entry-focus-title', tabindex:'-1', 'aria-live':'polite'});
      var content = h('article', {class:'inv-content'});
      var dialog = h('dialog', {class:'inv-focus', 'aria-labelledby':title.id}, [
        h('nav', {class:'inv-focus-bar', 'aria-label':'Entry reader'}, [back, previous, next, copy, expand]),
        crumb, title, content
      ]);
      if (!fromLink) {
        remember();
        // A preview can already be at the same hash in the owner editor.
        // Returning to a distinct directory URL lets native Back fire hashchange.
        if (location.hash === direct(item.row.id)) history.replaceState(history.state,'','#entries');
        history.pushState(Object.assign({},history.state,{entryReader:true}),'',direct(item.row.id));
      }
      function display(n) {
        if (n < 0 || n >= choices.length) return;
        index = n;
        var selected = choices[n];
        history.replaceState(history.state,'',direct(selected.row.id));
        document.title = selected.row.title + ' · Entries';
        crumb.textContent = selected.row.section + ' / ' + selected.label;
        title.textContent = selected.row.title;
        copy.replaceChildren(copyLink(selected,false));
        previous.disabled = n === 0;
        next.disabled = n === choices.length - 1;
        previous.title = previous.disabled ? 'First entry' : choices[n-1].row.title;
        next.title = next.disabled ? 'Last entry' : choices[n+1].row.title;
        content.textContent = '';
        body(selected,content);
        dialog.scrollTop = 0;
        if (dialog.open && (document.activeElement.disabled || !dialog.contains(document.activeElement))) {
          title.focus({preventScroll:true});
        }
      }
      function close() {
        if (!dialog.open) return;
        var picture = document.querySelector('#lbox .x');
        if (picture) picture.click();
        dialog.close(); dialog.remove(); focusView = null;
      }
      function dismiss() {
        if (pushed) { history.back(); return; }
        close();
        entry = null;
        document.title = 'Blawg';
        history.replaceState(history.state,'','#entries');
        if (item.read.isConnected) {
          reveal(item); item.read.focus({preventScroll:true});
          remember();
        }
      }
      previous.onclick = function () { display(index - 1); };
      next.onclick = function () { display(index + 1); };
      expand.onclick = function () {
        var full = dialog.classList.toggle('inv-max');
        expand.setAttribute('aria-pressed',String(full));
        expand.title = full ? 'Exit full window' : 'Full window';
      };
      back.onclick = dismiss;
      dialog.oncancel = function (ev) {
        ev.preventDefault(); dismiss();
      };
      dialog.onkeydown = function (ev) {
        if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || ev.target.closest('.tblw,pre')) return;
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
          ev.preventDefault(); display(index + (ev.key === 'ArrowLeft' ? -1 : 1));
        }
      };
      dialog.onclick = function (ev) {
        if (ev.target !== dialog) return;
        var rect = dialog.getBoundingClientRect();
        if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) dismiss();
      };
      root.appendChild(dialog);
      focusView = {dialog:dialog, close:close};
      display(index);
      dialog.showModal();
    }

    var panel = root.closest('.home-panel') || root;
    var guidance = h('p',{class:'inv-guidance'});
    var about = page.intro && h('button',{type:'button',class:'inv-about',text:'About these entries','aria-haspopup':'dialog'});
    if (about) about.onclick = function () { ui.about('About these entries',md(page.intro),about); };
    var help = h('div',{class:'inv-explain'},[guidance,about || null]);
    var picker = h('button',{type:'button', class:'inv-picker','aria-haspopup':'dialog','aria-expanded':'false'});
    var rail = h('div',{class:'inv-rail'});
    var nav = h('nav',{class:'inv-sections','aria-label':'Entry sections'},[picker,rail]);
    var list = h('div',{class:'inv-list',role:'region','aria-label':'Entries by section'});
    var stream = h('div',{class:'inv-stream'},[nav,list]);
    var missing = h('p',{class:'inv-unavailable',tabindex:'-1'},['That entry is unavailable. ', h('a',{href:'#entries',text:'Browse Entries'})]);
    missing.hidden = true;
    root.append(missing,help,stream);
    var visible = [], matching = [], active, capped, compact, stickyTop = 0, sectionTop = 0;
    var readied = false, scroller, frame, restoreFrame;

    function explain() {
      var hasPreview = visible.some(function (item) { return item.preview; });
      var hasRead = visible.some(function (item) { return item.full; });
      var plain = visible.some(function (item) { return !item.preview && !item.full; });
      var directOnly = visible.some(function (item) { return !item.preview && item.full; });
      function action(text, fn) {
        var btn = h('button',{type:'button',text:text});
        btn.onclick = fn;
        guidance.append(' ',btn);
      }
      if (!hasPreview && !hasRead) {
        var restricted = ui.tools.filtered() && items.some(function (item) { return item.preview || item.full; });
        guidance.textContent = restricted ? 'These matches are titles only.' : 'Titles only for now. Browse by section or tag.';
        if (restricted) action('Clear filters',ui.tools.clear);
        if (ui.tools.scope() === 'entries') {
          if (ui.coreAvailable()) action('Read Core Collections →',function () { ui.tools.setScope('core'); });
          else if (!restricted && ui.tools.filtered()) action('Clear filters',ui.tools.clear);
        }
      } else if (plain) {
        guidance.textContent = hasPreview ? 'Select a title marked + to preview it. Other titles are subjects I’m exploring.' :
          'Select Read for a full piece. Other titles are subjects I’m exploring.';
      } else if (!hasRead) guidance.textContent = 'Select a title marked + to preview it.';
      else if (directOnly) guidance.textContent = hasPreview ? 'Select + to preview, or Read for the full piece.' : 'Select a title or Read for the full piece.';
      else guidance.textContent = 'Select a title to preview it, or Read for the full piece.';
    }

    // A row has independent title, metadata and reader controls. The body is
    // rendered on demand. A title by itself never gets an empty disclosure.
    function addItem(group, r) {
      var full = !r.previewOnly && !r.question;
      var excerpt = !r.question && (r.excerpt || '').trim();
      var format = window.BlawgFormats.type(r), id = 'inv-' + r.id;
      var title = h('span',{class:'inv-title',text:r.title});
      var toggle = excerpt ? h('button',{type:'button',class:'inv-toggle','aria-expanded':'false',
        'aria-controls':id + '-preview'},[h('span',{class:'inv-sign','aria-hidden':'true'}),title]) : null;
      var head = toggle || (full ? h('a',{class:'inv-direct',href:direct(r.id),'aria-haspopup':'dialog'},[title]) : title);
      var meta = window.BlawgFormats.meta(h,r,ui.tools.tag,'inv-meta');
      var content = excerpt ? h('div',{class:'inv-content',hidden:'',id:id+'-preview'}) : null;
      var line = h('div',{class:'inv-line'},[head,meta]);
      var read = full ? h('a',{class:'inv-widen read-button',href:direct(r.id),'aria-label':'Read '+r.title,'aria-haspopup':'dialog',text:'Read'}) : null;
      var node = h('div',{id:id,tabindex:'-1',class:'inv-unit'},[line,content]);
      var wrap = h('article',{class:r.question?'inv-question':'inv-row'+(r.previewOnly?' inv-preview-only':''),
        'data-format':format,'data-entry':r.id},[node,read]);
      var links = full ? (r.links||[]).filter(function (l) { return !!piece(l.id); }) : [];
      var item = {row:r, wrap:wrap, node:node, read:read, toggle:toggle, group:group, full:full,
        label:window.BlawgFormats.labelFor(r), content:content, preview:excerpt, key:full&&videoKey(r.video),
        demo:full&&/^https:\/\/[^/\s]/.test(r.demo), links:links};
      idx[r.id] = item; items.push(item); group.items.push(item); group.rows.appendChild(wrap);
      if (excerpt && state.expanded.indexOf(r.id) !== -1) disclosure(item,true);
    }
    function disclosure(item, open, user) {
      if (!item.preview) return;
      if (open && !item.content.firstChild) item.content.append(md(item.preview),copyLink(item,true));
      item.content.hidden = !open;
      item.toggle.setAttribute('aria-expanded',String(open));
      if (!user) return;
      var glyph = item.toggle.firstChild;
      if (glyph.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches &&
          document.documentElement.getAttribute('data-reader-motion') !== 'off') {
        clearTimeout(item.glyphTimer); glyph.textContent = '#';
        item.glyphTimer = setTimeout(function () { glyph.textContent = ''; },155);
      }
      if (open) {
        var bottom = Math.min(list.getBoundingClientRect().bottom,window.innerHeight - 62);
        var hiddenBy = item.content.getBoundingClientRect().top + 60 - bottom;
        if (hiddenBy > 0) {
          var space = Math.max(0,item.wrap.getBoundingClientRect().top - viewTop());
          var delta = Math.min(hiddenBy,space);
          if (capped && list.getBoundingClientRect().bottom <= window.innerHeight) list.scrollTop += delta;
          else window.scrollBy(0,delta);
        }
      }
      remember();
    }
    list.addEventListener('click',function (ev) {
      if (!plainClick(ev)) return;
      var control = ev.target.closest('.inv-toggle,.inv-direct,.inv-widen');
      if (!control) return;
      var item = idx[control.closest('[data-entry]').dataset.entry];
      ev.preventDefault();
      if (control === item.toggle) disclosure(item,item.content.hidden,true);
      else if (item.full) {
        control.focus({preventScroll:true});
        widenEntry(item,false);
      }
    });
    sections.forEach(function (s,i) {
      var heading = h('h3',{class:'inv-heading',id:'entry-section-'+i,tabindex:'-1',text:s});
      var titles = h('div',{class:'inv-titles',id:'entry-titles-'+i});
      var box = h('section',{class:'inv-group','aria-labelledby':heading.id},[heading,titles]);
      var link = h('button',{type:'button','aria-controls':heading.id,text:s});
      var group = {name:s,box:box,rows:titles,heading:heading,link:link,items:[]};
      link.onclick = function () { jump(s); };
      groups.push(group); rail.appendChild(link); list.appendChild(box);
      rows.forEach(function (r) { if (r.section === s) addItem(group,r); });
    });
    picker.onclick = function () {
      ui.tools.sections(picker,matching.map(function (g) {
        return {label:g.name,value:g.name,current:g === active};
      }),jump);
    };

    function rect(el) { return el.getBoundingClientRect(); }
    function usable(el) { return el && el.isConnected && el.offsetWidth; }
    function atEnd() {
      if (capped) return list.scrollTop > 0 && list.scrollHeight - list.clientHeight - list.scrollTop <= 2;
      return rect(list).top < sectionTop && (rect(list).bottom <= innerHeight || document.documentElement.scrollHeight - scrollY - innerHeight <= 2);
    }
    function mark(group) {
      if (!group || group === active) return;
      if (active) active.link.removeAttribute('aria-current');
      active = group;
      group.link.setAttribute('aria-current','location');
      picker.textContent = 'Sections / ' + group.name;
    }
    // Use the actual group boundaries, not the moving sticky headings. There
    // are only seven, regardless of the number of entries.
    function track() {
      frame = 0;
      if (!matching.length || !usable(list)) return;
      var area = rect(list), top = capped ? area.top : sectionTop;
      if (capped) {
        var fits = area.bottom <= innerHeight + 1 || document.documentElement.scrollHeight - scrollY - innerHeight <= 2;
        list.classList.toggle('inv-ready',fits);
      }
      // If no boundary can move, keep the reader's explicit section choice.
      if (capped && list.scrollHeight <= list.clientHeight && matching.indexOf(active) >= 0) return;
      var group = matching[0];
      if (atEnd()) group = matching[matching.length-1];
      else matching.forEach(function (g) { if (rect(g.box).top <= top + 2) group = g; });
      mark(group);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(track);
    }
    function layout() {
      if (!usable(list) || !matching.length) return;
      var strip = ui.tools.shelf, bar = document.getElementById('bar');
      stickyTop = (bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
        + (strip && getComputedStyle(strip).position === 'sticky' ? strip.offsetHeight : 0);
      var spare = innerHeight - stickyTop;
      var wide = matchMedia('(min-width:761px)').matches;
      var railWidth = parseFloat(getComputedStyle(rail).width) || 178;
      compact = !wide || stream.clientWidth < railWidth + 418 || rail.scrollHeight > spare - 68;
      stream.classList.toggle('inv-compact',compact);
      // Coarse pointers, stacked layouts and single scopes scroll as a document.
      capped = !compact && !!root.closest('.directory.paired') && ui.tools.scope() === 'all' &&
        matchMedia('(min-width:1100px) and (min-height:600px) and (pointer:fine)').matches;
      stream.classList.toggle('inv-capped',capped);
      if (!capped) list.classList.remove('inv-ready');
      var pickHeight = compact ? picker.offsetHeight : 0;
      sectionTop = stickyTop + pickHeight;
      stream.style.setProperty('--picker',pickHeight + 'px');
      if (capped) {
        var overhead = rect(stream).top - rect(panel).top;
        stream.style.setProperty('--reserve',Math.max(172,Math.ceil(overhead)+78)+'px');
      }
      var sticks = capped && panel.offsetHeight <= spare - 40;
      panel.classList.toggle('inv-stick',sticks);
      list.tabIndex = capped && list.scrollHeight > list.clientHeight ? 0 : -1;
      track();
    }
    function exposeList() {
      if (!capped) return;
      if (rect(list).bottom > innerHeight || rect(list).top < stickyTop) {
        window.scrollBy(0,rect(panel).top - stickyTop);
      }
      track();
    }
    function showControl(control) {
      var top = viewTop() + 4, bottom = Math.min(innerHeight - 62,rect(list).bottom) - 6;
      var r = rect(control);
      var delta = r.top < top || r.height > bottom - top ? r.top - top : Math.max(0,r.bottom - bottom);
      if (delta && capped) list.scrollTop += delta;
      else if (delta) window.scrollBy(0,delta);
    }
    var restoringFocus = false;
    list.addEventListener('focusin',function (ev) {
      // Moving a row between pointerdown and click would swallow the click.
      if (restoringFocus || !ev.target.matches(':focus-visible')) return;
      exposeList();
      if (ev.target === list || ev.target.classList.contains('inv-heading')) return;
      showControl(ev.target);
    });
    list.addEventListener('keydown',function (ev) {
      if (!capped || ev.altKey || ev.metaKey || ev.ctrlKey) return;
      if (ev.target !== list && !ev.target.classList.contains('inv-heading')) return;
      var page = Math.max(40,list.clientHeight - headingHeight() - 24);
      var deltas = {Home:-list.scrollHeight,End:list.scrollHeight,PageUp:-page,PageDown:page,ArrowDown:40,ArrowUp:-40};
      if (!Object.prototype.hasOwnProperty.call(deltas,ev.key)) return;
      ev.preventDefault(); list.scrollTop += deltas[ev.key];
    });
    function jump(name) {
      var group = matching.find(function (g) { return g.name === name; });
      if (!group || !usable(list)) return false;
      layout(); exposeList();
      if (capped) list.scrollTop += rect(group.box).top - rect(list).top;
      else window.scrollBy(0,rect(group.box).top - sectionTop);
      group.heading.focus({preventScroll:true});
      mark(group); remember();
      return true;
    }
    function headingHeight() { return active ? active.heading.offsetHeight : 34; }
    function viewTop() { return (capped ? rect(list).top : sectionTop) + headingHeight(); }
    function reveal(item) {
      layout(); exposeList();
      var top = (capped ? rect(list).top : sectionTop) + item.group.heading.offsetHeight;
      var distance = rect(item.wrap).top - top;
      if (capped) list.scrollTop += distance;
      else window.scrollBy(0,distance);
      mark(item.group);
    }
    function remember() {
      if (readied && !focusView && root.isConnected) ui.remember();
    }
    // Store one landmark near the top without measuring every title when
    // scrolling. The same item can be found again after a viewport rotation.
    function anchor() {
      var top = viewTop(), lo = 0, hi = visible.length, area = rect(list);
      if (!usable(list) || area.top >= innerHeight || area.bottom < top) return null;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (rect(visible[mid].wrap).bottom <= top) lo = mid + 1;
        else hi = mid;
      }
      var item = visible[lo];
      return item && {id:item.row.id, offset:rect(item.wrap).top - top, section:item.group.name};
    }
    function save() {
      if (!readied || focusView) return state;
      state.entry = entry;
      state.expanded = items.filter(function (item) { return item.content && !item.content.hidden; }).map(function (item) { return item.row.id; });
      state.top = capped ? list.scrollTop : 0;
      state.width = innerWidth; state.height = innerHeight;
      state.section = active && active.name;
      state.anchor = anchor();
      var control = document.activeElement;
      var row = control && control.closest('[data-entry]');
      state.focus = row && list.contains(row) ? {
        id:row.dataset.entry, which:control.className,
        index:Array.prototype.indexOf.call(row.querySelectorAll('button,a,.inv-unit'),control)
      } : null;
      return state;
    }
    function restore(old) {
      if (!usable(list)) return;
      if (capped) list.scrollTop = old.top || 0;
      track();
      var a = old.anchor, item = a && idx[a.id];
      var resized = innerWidth !== old.width || innerHeight !== old.height;
      if (a && (!item || item.wrap.hidden)) {
        var nearest = matching.reduce(function (best,g) {
          function distance(group) { return Math.abs(sections.indexOf(group.name) - sections.indexOf(a.section)); }
          return !best || distance(g) < distance(best) ? g : best;
        },null);
        if (nearest) jump(nearest.name);
      } else if (a && (resized || (anchor() || {}).id !== a.id)) {
        if (capped) exposeList();
        var delta = rect(item.wrap).top - viewTop() - a.offset;
        if (capped) list.scrollTop += delta;
        else window.scrollBy(0,delta);
      }
      var focus = old.focus && idx[old.focus.id];
      if (focus && !focus.wrap.hidden) {
        var controls = focus.wrap.querySelectorAll('button,a,.inv-unit');
        var control = controls[old.focus.index];
        if (!control || control.className !== old.focus.which) {
          control = Array.prototype.find.call(controls,function (el) { return el.className === old.focus.which; }) || focus.node;
        }
        // A portrait anchor and its opener may no longer fit together in landscape.
        if (resized) showControl(control);
        restoringFocus = true;
        control.focus({preventScroll:true});
        restoringFocus = false;
      }
      track();
    }
    function land(id, restoring) {
      var target = id && idx[id], old = Object.assign({},state);
      readied = true; layout();
      if (restoring) restore(old);
      if (id && (!target || target.wrap.hidden)) {
        missing.hidden = false;
        missing.scrollIntoView({block:'center'}); missing.focus({preventScroll:true});
      } else if (target && (!restoring || (history.state || {}).entryReader || (target.full && !inEditor))) {
        document.title = target.row.title + ' · Entries';
        var open = target.full && (!(inEditor && target.preview) || (history.state || {}).entryReader);
        if (!open && target.preview) disclosure(target,true);
        if (!restoring) {
          reveal(target);
          (target.toggle || target.read || target.node).focus({preventScroll:true});
        }
        if (open) widenEntry(target,true);
      }
      if (restoring && !focusView && missing.hidden) {
        restoreFrame = requestAnimationFrame(function () {
          layout();
          if (root.isConnected && !focusView) restore(old);
        });
      }
      remember();
    }
    function apply() {
      var key = ui.tools.filterKey(), changed = state.filterKey !== key;
      if (changed) {
        state.filterKey = key; state.top = 0; state.anchor = null; state.focus = null;
        list.scrollTop = 0; missing.hidden = true;
      }
      visible = []; matching = [];
      groups.forEach(function (group) {
        var count = 0;
        group.items.forEach(function (item) {
          item.wrap.hidden = !ui.tools.matches(item.row.title,item.row.tags,item.row);
          if (!item.wrap.hidden) { visible.push(item); count++; }
        });
        group.link.hidden = group.box.hidden = !count;
        if (count) matching.push(group);
      });
      window.BlawgInvestigations.publishedSections = matching.map(function(g){return g.name;});
      window.dispatchEvent(new CustomEvent('blawg:sections'));
      explain(); layout();
      if (changed && matching.length) mark(matching[0]);
      return visible.length;
    }
    function listen() {
      schedule(); clearTimeout(scroller); scroller = setTimeout(remember,120);
    }
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',layout);
    list.addEventListener('scroll',listen,{passive:true});
    if (window.ResizeObserver) {
      observer = new ResizeObserver(layout);
      [panel,stream,nav,rail,list,ui.tools.shelf,document.getElementById('bar')].forEach(function (el) { if (el) observer.observe(el); });
    }
    function pauseAll() {
      if (focusView) focusView.close();
    }
    current = { snapshot:save, pause:pauseAll, jump:jump, land:land, matches:function (id) {return !!idx[id] && !idx[id].wrap.hidden;},
      dispose:function () {
        clearTimeout(scroller); cancelAnimationFrame(frame); cancelAnimationFrame(restoreFrame);
        if (observer) observer.disconnect();
        window.removeEventListener('resize',layout);
        window.removeEventListener('scroll',schedule);
        pauseAll();
      }
    };
    ui.tools.register(rows);
    ui.bind(apply);
  }
  window.BlawgInvestigations = {
    sections:sections.slice(), open:open, leave:leave, pause:pause, snapshot:snapshot,
    jump:function(name){return current && current.jump(name);},
    land:function(id,restoring){if (current) current.land(id,restoring);},
    matches:function(id){return current && current.matches(id);}
  };
})();
