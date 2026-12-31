/* Only render approved previews on demand. Read is a normal document link. */
(function () {
  'use strict';
  window.BlawgCore = function (o) {
    var h = o.h, restore = !!o.saved.coreOpen;
    var opened = o.saved.coreOpen || (o.saved.coreOpen = Object.create(null));
    return function row(p, selected, draft) {
      var name = 'preview-' + p.id, label = 'Read the full ' + (/^(Essay|Blog post|Case study)$/i.test(p.type) ? p.type.toLowerCase() : 'piece');
      // Keep custom previews intact. For older pieces, use the opening
      // paragraph of the description and keep a short epigraph with it.
      var excerpt = p.corePreview;
      if (excerpt == null) {
        var blocks = (p.desc || '').trim().split(/\r?\n[ \t]*\r?\n/);
        excerpt = blocks.slice(0,blocks[0].length < 72 ? 2 : 1).join('\n\n');
      }
      var cover = p.img && imagePath(draft ? '../' + p.img : p.img);
      var title = h('span', { class:'core-title', text:p.title });
      var readable = !!p.body && !p.locked || !!draft;
      var approved = !!String(excerpt || '').trim();
      if (!readable && !approved && !cover) {
        title.id = 'core-title-' + p.id;
        return h('article', {class:'core-row core-plain','data-id':p.id},[title]);
      }
      var toggle = h('button', { class:'core-toggle', type:'button', id:'core-title-' + p.id, 'aria-controls':name, 'aria-label':p.title },
        [h('span', { class:'core-sign', 'aria-hidden':'true' }),title]);
      var region = h('div', { id:name, class:'core-content' });
      var item = h('article', { class:'core-row', 'data-id':p.id, 'aria-labelledby':toggle.id }, [toggle, region]);
      var area, pics = [];
      function save() { if (!draft && item.isConnected && o.remember) o.remember(); }
      function imagePath(src) {
        var key = src.replace(/^(?:\.\.\/blawg\/|\.\/|blawg\/)/, '');
        return draft && draft.images['blawg/' + key] || src;
      }
      function paint(markdown) {
        var source = h('template');
        source.innerHTML = o.render(markdown, { piece:o.piece });
        var content = source.content || source;
        var image = cover;
        if (draft) Array.prototype.forEach.call(content.querySelectorAll('a'), function (a) {
          a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true');
        });
        Array.prototype.forEach.call(content.querySelectorAll('img'), function (im) {
          var path = im.getAttribute('src');
          if (draft) im.setAttribute('src', imagePath(path));
          if (cover && (path === cover || '../blawg/' + path === cover || im.getAttribute('src') === cover)) {
            image = null;
          }
        });
        area.textContent = ''; pics = [];
        if (image) area.appendChild(h('button', { type:'button', class:'core-photo', 'aria-label':'Enlarge preview image' },
          [h('img', { src:image, alt:'', decoding:'async' })]));
        while (content.firstChild) area.appendChild(content.firstChild);
        Array.prototype.forEach.call(area.querySelectorAll('img'), function (im) {
          var n = pics.length;
          pics.push({ src:im.getAttribute('src'), alt:im.alt });
          if (!im.closest('a')) (im.closest('button') || im).onclick = function () { o.lightbox(pics, n); };
        });
      }
      function populate() {
        region.appendChild(window.BlawgFormats.meta(h,p,draft ? null : o.tag,'core-topics'));
        if (approved || cover) {
          area = h('div', {class:'body core-preview'});
          region.appendChild(area);
          paint(excerpt || '');
        }
        if (readable) region.appendChild(h('a', { class:'collection-piece read-button', text:'Read',
          href:draft ? null : o.piece(p.id), 'aria-label':label + ', ' + p.title,
          'aria-disabled':draft ? 'true' : null }));
      }
      function show(open) {
        toggle.setAttribute('aria-expanded', String(open));
        item.classList.toggle('core-open', open);
        region.hidden = !open;
        if (open && !region.firstChild) populate();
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
        item.classList.add('flipping');
        setTimeout(function(){item.classList.remove('flipping');},180);
        show(open);
        if(open && !draft && region.getBoundingClientRect().top > innerHeight - 80) {
          item.scrollIntoView({block:'start'});
        }
        save();
      };
      item.onkeydown = function (event) {
        if (event.key === 'Escape' && !region.hidden) {
          event.preventDefault(); toggle.click(); toggle.focus({ preventScroll:true });
        }
      };
      if (!draft && selected && !restore) { opened[p.id] = 0; o.saved.coreCurrent = p.id; }
      if (!draft && o.saved.coreCurrent === p.id) o.select(p.i);
      show(!!draft || Object.prototype.hasOwnProperty.call(opened, p.id));
      return item;
    };
  };
})();
