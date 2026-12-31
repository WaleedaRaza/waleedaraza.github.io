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
    var state = ui.previous || {};
    var observer;
    var rows = page.entries.filter(function (r) { return r.state === 'live'; }).sort(function (a,b) { return a.order - b.order; });
    function piece(id) { return ui.piece(id); }
    function href(item) {
      return item.full && !inEditor && ui.entryHref ? ui.entryHref(item.row.id) : direct(item.row.id);
    }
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
      var copy = h('a', { class:'inv-copy', href:href(item), title:label, 'aria-label':label });
      if (icon) {
        copy.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14l4-4m-6 1-3 3a4 4 0 0 0 6 6l3-3m2-4 3-3a4 4 0 0 0-6-6l-3 3"/></svg>';
      } else copy.textContent = 'Copy link';
      var original = copy.innerHTML, timer;
      copy.onclick = function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        var url = new URL(href(item), location.href).href;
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
    function previewEntry(item, fromLink) {
      var choices = visible.filter(function (x) { return x.full; });
      var index = choices.indexOf(item);
      if (index < 0) return;
      if (!fromLink) {
        remember();
        // The editor preview may already have this item's canonical hash.
        if (location.hash === direct(item.row.id)) history.replaceState(history.state,'','#entries');
        history.pushState(Object.assign({},history.state,{entryReader:true}),'',direct(item.row.id));
      }
      ui.readPage({
        kind:'entry', items:choices, index:index, backLabel:'Back to Entries',
        pushed:!!(history.state||{}).entryReader, fallback:'#entries',
        title:function (selected) { return selected.row.title; },
        href:function (selected) { return direct(selected.row.id); },
        draw:function (page,selected) {
          var row = selected.row;
          document.title = row.title + ' · Entries';
          var content = h('div',{class:'inv-content'});
          var article = h('article',{'aria-labelledby':'entry-focus-title'},[
            h('div',{class:'inv-crumb',text:row.section+' / '+selected.label}),
            h('h1',{id:'entry-focus-title','aria-live':'polite',text:row.title}),content
          ]);
          body(selected,content);
          page.appendChild(article);
        }
      });
    }

    var list=h('div',{class:'inv-list'});
    var missing=h('p',{class:'inv-unavailable',tabindex:'-1',hidden:''},[
      'That entry is unavailable. ',h('a',{href:'#entries',text:'Browse Entries'})
    ]);
    root.append(missing,list);
    var heading=root.closest('.home-panel') && root.closest('.home-panel').querySelector('h2');
    if (page.intro && page.intro.trim() && heading && ui.about) {
      var about=h('button',{type:'button',class:'inv-about',text:'About','aria-label':'About these entries','aria-haspopup':'dialog'});
      about.onclick=function(){ui.about('About these entries',md(page.intro),about);};
      heading.appendChild(about);
    }
    var visible=[], activeSections, ready=false, timer;
    // Browsing and searching have independent open sections and scroll positions.
    // Clearing filters puts the original table of contents back as it was.
    state.sections=state.sections || {};
    state.expanded=state.expanded || [];
    function remember() {
      if (ready && root.isConnected) ui.remember();
    }
    function sign(){return h('span',{class:'inv-sign','aria-hidden':'true'});}
    function flip(toggle) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches ||
          document.documentElement.getAttribute('data-reader-motion')==='off') return;
      var glyph=toggle.firstChild;
      clearTimeout(glyph.flipTimer);
      glyph.textContent='#';
      glyph.flipTimer=setTimeout(function(){glyph.textContent='';},150);
    }
    function showGroup(g,open) {
      g.toggle.setAttribute('aria-expanded',String(open));
      g.rows.hidden=!open;
      if (open) {
        g.rows.scrollTop=activeSections[g.name] || 0;
        g.rows.tabIndex=g.rows.scrollHeight>g.rows.clientHeight ? 0 : -1;
      }
    }
    function setGroup(g,open) {
      if (open) activeSections[g.name]=0;
      else delete activeSections[g.name];
      showGroup(g,open);
    }
    function saveTop(g) {
      if (!g.rows.hidden && !g.box.hidden && g.rows.offsetHeight) activeSections[g.name]=g.rows.scrollTop;
    }
    function updateSection(g) {
      showGroup(g,Object.prototype.hasOwnProperty.call(activeSections,g.name));
    }
    function opening(text) {
      return String(text || '').split(/\r?\n[ \t]*\r?\n/).filter(function(p){
        return p.trim() && !/^#{1,4} [^\n]+$|^---+$/.test(p.trim());
      }).slice(0,1).join('');
    }
    function addItem(group,r) {
      var id='inv-'+r.id, title=h('span',{class:'inv-title',text:r.title});
      var allowFull=!r.question && !r.previewOnly;
      var links=allowFull ? (r.links || []).filter(function(l){return !!piece(l.id);}) : [];
      var key=allowFull && videoKey(r.video), demo=allowFull && /^https:\/\/[^/\s]/.test(r.demo);
      var full=!!(allowFull && ((r.body || '').trim() || key || demo || links.length));
      // An explicit preview always wins. Only published, complete entries may
      // fall back to their opening paragraph or to the available attachment.
      var excerpt=!r.question && ((r.excerpt || '').trim() || (full && opening(r.body)));
      var toggle=excerpt || full ? h('button',{type:'button',class:'inv-toggle','aria-expanded':'false',
        'aria-controls':id+'-preview'},[sign(),title]) : null;
      var content=toggle && h('div',{class:'inv-content',hidden:'',id:id+'-preview'});
      var node=h('div',{class:'inv-unit',id:id,tabindex:'-1'},[toggle || title,content]);
      var wrap=h('article',{class:toggle?'inv-row'+(full?'':' inv-preview-only'):'inv-question',
        'data-entry':r.id,'data-format':window.BlawgFormats.type(r)},[node]);
      var item={row:r,group:group,wrap:wrap,node:node,toggle:toggle,content:content,full:full,
        key:key,demo:demo,links:links,preview:excerpt,label:window.BlawgFormats.labelFor(r)};
      idx[r.id]=item;
      items.push(item);
      group.items.push(item);
      group.rows.appendChild(wrap);
      if (toggle && state.expanded.indexOf(r.id)!==-1) disclosure(item,true);
    }
    function populate(item) {
      var content=item.content, row=item.row;
      content.appendChild(window.BlawgFormats.meta(h,row,ui.tools.tag,'inv-meta'));
      if (item.preview) content.appendChild(md(item.preview));
      if (item.full && !item.preview) attachments(item,content);
      var read=item.full ? h('a',{class:'inv-widen read-button',href:href(item),'aria-label':'Read '+row.title,text:'Read'}) : null;
      content.appendChild(h('div',{class:'inv-actions'},[copyLink(item,true),read]));
    }
    function disclosure(item,open) {
      if (open && !item.content.firstChild) populate(item);
      item.content.hidden=!open;
      item.toggle.setAttribute('aria-expanded',String(open));
      if (!open) item.content.querySelectorAll('iframe').forEach(function(frame){
        frame.remove();
        var play=item.content.querySelector('.inv-links button');
        if (play) play.hidden=false;
      });
    }
    function topEdge() {
      var bar=document.getElementById('bar'), strip=ui.tools.shelf;
      function height(el){return el && getComputedStyle(el).position==='sticky' ? el.offsetHeight : 0;}
      return height(bar)+height(strip);
    }
    function revealArea(el) {
      var rect=el.getBoundingClientRect();
      if (rect.bottom+100>innerHeight || rect.top<topEdge()) el.scrollIntoView({block:'start'});
    }
    function revealItem(item,link) {
      var rows=item.group.rows;
      var area=rows.getBoundingClientRect(), rect=item.wrap.getBoundingClientRect();
      var over=rect.bottom-area.bottom;
      if (link || rect.top<area.top) rows.scrollTop+=rect.top-area.top;
      else if (over>0) rows.scrollTop+=Math.min(rect.top-area.top,over);
      if (link) item.group.toggle.scrollIntoView({block:'start'});
      else revealArea(item.toggle);
    }
    list.addEventListener('click',function(ev) {
      if (!plainClick(ev)) return;
      var control=ev.target.closest('.inv-toggle,.inv-widen');
      if (!control) return;
      var item=idx[control.closest('[data-entry]').dataset.entry];
      if (control===item.toggle) {
        flip(control);
        disclosure(item,item.content.hidden);
        if (!item.content.hidden) revealItem(item,false);
      } else {
        control.focus({preventScroll:true});
        if (inEditor && ui.readPage) {
          ev.preventDefault();
          previewEntry(item,false);
          return;
        }
      }
      remember();
    });
    sections.forEach(function(name,i){
      var titles=h('div',{class:'inv-titles',id:'entry-titles-'+i,role:'region','aria-labelledby':'entry-section-'+i,hidden:''});
      var toggle=h('button',{type:'button',class:'inv-section-toggle','aria-controls':titles.id,'aria-expanded':'false'},[
        sign(),h('span',{text:name})
      ]);
      var title=h('h3',{class:'inv-heading',id:'entry-section-'+i},[toggle]);
      var box=h('section',{class:'inv-group','aria-labelledby':title.id},[title,titles]);
      var group={name:name,box:box,rows:titles,toggle:toggle,items:[]};
      groups.push(group); list.appendChild(box);
      rows.forEach(function(r){if (r.section===name) addItem(group,r);});
      toggle.onclick=function() {
        flip(toggle);
        setGroup(group,titles.hidden);
        if (!titles.hidden) revealArea(toggle);
        remember();
      };
      titles.addEventListener('scroll',function(){
        saveTop(group); clearTimeout(timer); timer=setTimeout(remember,120);
      },{passive:true});
    });
    // A result only needs one tap to read its preview. Default browsing starts
    // with just seven headings, even when hundreds of entries are published.
    function apply() {
      var filtered=ui.tools.filtered(), key=ui.tools.filterKey();
      groups.forEach(saveTop);
      if (filtered && (!state.results || state.filterKey!==key)) {
        state.results={};
        groups.forEach(function(g){state.results[g.name]=0;});
      }
      state.filterKey=key;
      activeSections=filtered ? state.results : state.sections;
      missing.hidden=true; visible=[];
      var names=[];
      groups.forEach(function(g){
        var start=visible.length;
        g.items.forEach(function(item) {
          item.wrap.hidden=!ui.tools.matches(item.row.title,item.row.tags,item.row);
          if (!item.wrap.hidden) visible.push(item);
        });
        g.box.hidden=start===visible.length;
        if (!g.box.hidden) {
          names.push(g.name);
          updateSection(g);
        }
      });
      window.BlawgInvestigations.publishedSections=names;
      window.dispatchEvent(new CustomEvent('blawg:sections'));
      return visible.length;
    }
    function jump(name) {
      var group=groups.find(function(g){return g.name===name && !g.box.hidden;});
      if (!group || !list.offsetWidth) return false;
      setGroup(group,true);
      group.toggle.scrollIntoView({block:'start'});
      group.toggle.focus({preventScroll:true});
      remember();
      return true;
    }
    function save() {
      if (!ready) return state;
      state.entry=entry;
      groups.forEach(saveTop);
      state.expanded=items.filter(function(item){return item.content && !item.content.hidden;})
        .map(function(item){return item.row.id;});
      var control=document.activeElement;
      var row=control && control.closest('[data-entry]');
      state.focus=row && list.contains(row) ? {id:row.dataset.entry,
        index:Array.prototype.indexOf.call(row.querySelectorAll('button,a,.inv-unit'),control)} : null;
      return state;
    }
    function restoreFocus(focus) {
      var item=focus && idx[focus.id];
      if (!item || !item.wrap.offsetWidth) return;
      var control=item.wrap.querySelectorAll('button,a,.inv-unit')[focus.index];
      if (control && control.offsetWidth) control.focus({preventScroll:true});
    }
    function land(id,restoring) {
      var target=id && idx[id];
      ready=true;
      if (id && (!target || target.wrap.hidden)) {
        missing.hidden=false;
        missing.scrollIntoView({block:'center'}); missing.focus({preventScroll:true});
      } else if (target && (!restoring || state.entry!==id || (history.state || {}).entryReader)) {
        document.title=target.row.title+' · Entries';
        setGroup(target.group,true);
        if (target.toggle) disclosure(target,true);
        revealItem(target,true);
        (target.toggle || target.node).focus({preventScroll:true});
        if (inEditor && ui.readPage && target.full && (history.state || {}).entryReader) return previewEntry(target,true);
      } else if (restoring) {
        restoreFocus(state.focus);
      }
      remember();
    }
    if (window.ResizeObserver) {
      observer=new ResizeObserver(function(){
        groups.forEach(function(g){
          if (g.rows.offsetHeight) g.rows.tabIndex=g.rows.scrollHeight>g.rows.clientHeight ? 0 : -1;
        });
      });
      groups.forEach(function(g){observer.observe(g.rows);});
    }
    current={snapshot:save,jump:jump,land:land,matches:function(id){return !!idx[id] && !idx[id].wrap.hidden;},
      dispose:function(){
        clearTimeout(timer);
        if (observer) observer.disconnect();
        ready=false;
      }
    };
    ui.tools.register(rows);
    ui.bind(apply);
  }
  window.BlawgInvestigations = {
    sections:sections.slice(), open:open, leave:leave, snapshot:snapshot,
    jump:function(name){return current && current.jump(name);},
    land:function(id,restoring){if (current) current.land(id,restoring);},
    matches:function(id){return current && current.matches(id);}
  };
})();
