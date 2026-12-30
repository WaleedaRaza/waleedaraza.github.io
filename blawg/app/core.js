/* Older pieces inherit their introduction. Fetch the opening paragraphs only
   when a reader expands a preview without custom text. */
(function () {
  'use strict';
  function opening(text) {
    return String(text || '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)
      .filter(function (block) { return block.trim() && !/^#{1,4} [^\n]+$|^---+$/.test(block.trim()); })
      .slice(0, 2).join('\n\n');
  }

  window.BlawgCore = function (o) {
    var h = o.h, restore = !!o.saved.coreOpen;
    var opened = o.saved.coreOpen || (o.saved.coreOpen = Object.create(null));
    return function row(p, selected, draft) {
      var name = 'preview-' + p.id, label = 'Read the full piece';
      var toggle = h('button', { class:'core-toggle', type:'button', id:'core-title-' + p.id, 'aria-controls':name },
        [h('span', { class:'core-sign', 'aria-hidden':'true' }), p.title]);
      var region = h('div', { id:name, class:'core-content' });
      var link = h('a', { class:'collection-piece', href:draft ? null : o.piece(p.id),
        'aria-label':label + ', ' + p.title, 'aria-current':selected && !draft ? 'true' : null,
        'aria-disabled':draft ? 'true' : null, title:label },
        [h('span', { class:'core-read' }), h('span', { class:'core-name', text:p.title })]);
      var item = h('article', { class:'core-row', 'data-id':p.id, 'aria-labelledby':toggle.id }, [toggle, region, link]);
      var area, ready, timer;
      function save() { if (!draft && item.isConnected && o.remember) o.remember(); }
      function imagePath(src) {
        var key = src.replace(/^(?:\.\.\/blawg\/|\.\/|blawg\/)/, '');
        return draft && draft.images['blawg/' + key] || src;
      }
      function paint(markdown) {
        var source = h('template');
        source.innerHTML = o.render(markdown, { piece:o.piece });
        var content = source.content || source;
        var image = p.img && imagePath(draft ? '../' + p.img : p.img);
        var pics = [];
        if (draft) Array.prototype.forEach.call(content.querySelectorAll('a'), function (a) {
          a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true');
        });
        Array.prototype.forEach.call(content.querySelectorAll('img'), function (im) {
          var path = im.getAttribute('src');
          if (draft) im.setAttribute('src', imagePath(path));
          if (image && (path === image || '../blawg/' + path === image || im.getAttribute('src') === image)) image = null;
        });
        area.textContent = '';
        if (image) area.appendChild(h('button', { type:'button', class:'core-photo', 'aria-label':'Enlarge preview image' },
          [h('img', { src:image, alt:'', decoding:'async' })]));
        while (content.firstChild) area.appendChild(content.firstChild);
        Array.prototype.forEach.call(area.querySelectorAll('img'), function (im, n) {
          pics.push({ src:im.getAttribute('src'), alt:im.alt });
          if (!im.closest('a')) (im.closest('button') || im).onclick = function () { o.lightbox(pics, n); };
          im.onload = restoreScroll;
        });
        ready = true;
        window.requestAnimationFrame(restoreScroll);
      }
      function checkEnd() {
        if (!area.offsetHeight) return;
        var range = area.scrollHeight - area.clientHeight;
        area.tabIndex = range > 2 ? 0 : -1;
        area.classList.toggle('core-more', range - area.scrollTop > 2);
      }
      function restoreScroll() {
        if (!ready || region.hidden) return;
        if (!draft && opened[p.id]) area.scrollTop = opened[p.id];
        checkEnd();
      }
      function populate() {
        var topics = h('div',{class:'core-topics'});
        if (p.type) topics.appendChild(h('span',{text:p.type}));
        (p.tags || []).forEach(function (tag) {
          var label = h(draft ? 'span' : 'button',{text:'#' + tag});
          if (!draft) {
            label.type = 'button';
            label.setAttribute('aria-label','Filter all writing by ' + tag);
            label.onclick = function () { o.tag(tag); };
          }
          topics.appendChild(label);
        });
        if (topics.firstChild) region.appendChild(topics);
        area = h('div', { class:'body core-preview', role:'region', tabindex:0, 'aria-labelledby':toggle.id });
        region.appendChild(area);
        if (window.ResizeObserver) new ResizeObserver(checkEnd).observe(area);
        area.onscroll = function () {
          checkEnd();
          if (draft || !ready || region.hidden || !area.offsetHeight) return;
          opened[p.id] = area.scrollTop;
          clearTimeout(timer); timer = setTimeout(save, 140);
        };
        var excerpt = p.corePreview == null ? p.desc : p.corePreview;
        if ((excerpt || '').trim()) paint(excerpt);
        else if (draft) paint(opening(draft.text));
        else if (p.body && !p.locked) {
          area.textContent = 'Loading…';
          o.body(p.id).then(function (text) { paint(opening(text)); }, function () {
            paint('');
            if (!area.firstChild) area.textContent = 'Preview unavailable.';
          });
        } else paint('');
      }
      function show(open) {
        toggle.setAttribute('aria-expanded', String(open));
        item.classList.toggle('core-open', open);
        region.hidden = !open;
        link.firstChild.textContent = open ? label : '';
        if (open && !area) populate();
        if (open) restoreScroll();
      }
      toggle.onclick = function () {
        var open = region.hidden;
        if (!draft) {
          if (open) {
            opened[p.id] = 0;
            o.saved.coreCurrent = p.id;
            o.select(p.i);
          } else {
            delete opened[p.id];
            if (o.saved.coreCurrent === p.id) { o.saved.coreCurrent = null; o.select(null); }
          }
        }
        show(open);
        if (open) {
          item.classList.add('react');
          if (!draft && item.getBoundingClientRect().bottom > window.innerHeight) item.scrollIntoView({ block:'nearest' });
        } else item.classList.remove('react');
        save();
      };
      item.onkeydown = function (event) {
        if (event.key === 'Escape' && !region.hidden) { toggle.click(); toggle.focus({ preventScroll:true }); }
      };
      if (!draft && selected && !restore) { opened[p.id] = 0; o.saved.coreCurrent = p.id; }
      if (!draft && o.saved.coreCurrent === p.id) o.select(p.i);
      show(!!draft || Object.prototype.hasOwnProperty.call(opened, p.id));
      return item;
    };
  };
})();
