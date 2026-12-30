/* Only display an approved preview. A missing preference inherits the public
   description. An explicitly blank excerpt makes the title a direct link. */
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
      var name = 'preview-' + p.id, label = 'Read the full ' + (/^(Essay|Blog post|Case study)$/i.test(p.type) ? p.type.toLowerCase() : 'piece');
      var excerpt = p.corePreview == null ? p.desc : p.corePreview;
      var cover = p.img && imagePath(draft ? '../' + p.img : p.img);
      var title = h('span', { class:'core-title', text:p.title });
      var approved = !!String(excerpt || '').trim() || !!draft;
      var readable = !!p.body && !p.locked || !!draft;
      var line = h('span', { class:'core-line', id:'core-line-' + p.id });
      var toggle = h('button', { class:'core-toggle', type:'button', id:'core-title-' + p.id, 'aria-controls':name, 'aria-label':p.title },
        [h('span', { class:'core-sign', 'aria-hidden':'true' }),
          cover ? h('img', { class:'core-thumb', src:cover, alt:'', loading:'lazy', decoding:'async' }) : null,
          h('span', { class:'core-copy' }, [title, line])]);
      var topics = window.BlawgFormats.meta(h,p,draft ? null : o.tag,'core-topics');
      var region = h('div', { id:name, class:'core-content' });
      var link = h('a', { class:'collection-piece read-button', text:'Read', href:draft ? null : o.piece(p.id),
        'aria-label':label + ', ' + p.title, 'aria-current':selected && !draft ? 'true' : null,
        'aria-disabled':draft ? 'true' : null, title:label });
      if (!approved) {
        toggle = h(readable ? 'a' : 'span',{class:'core-direct',id:toggle.id,href:readable ? o.piece(p.id):null},[title]);
      }
      var item = h('article', { class:'core-row', 'data-id':p.id, 'aria-labelledby':toggle.id }, [toggle, topics, readable ? link:null, approved ? region:null]);
      if (!approved) return item;
      var area, pics = [];
      function lead(markdown) {
        var source = h('template');
        source.innerHTML = o.render(opening(markdown), { piece:o.piece });
        // An author's short opening paragraph or sentence can stand by itself.
        // Never run it into the following paragraph or display raw Markdown.
        var words = (source.content || source).textContent.trim().split(/\n/)[0].replace(/\s+/g, ' ');
        var sentence = words.match(/^.{12,96}?[.!?](?=\s|$)/);
        if (sentence) words = sentence[0];
        else if (words.length > 96) {
          var phrase = words.slice(0, 96).replace(/\s+\S*$/, '');
          words = phrase.replace(/([,;:])[^,;:]{0,24}$/, '') + '\u2026';
        }
        line.textContent = words;
        line.hidden = !words;
      }
      lead(excerpt || opening(draft && draft.text));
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
        area = h('div', {class:'body core-preview'});
        region.appendChild(area);
        paint(excerpt || opening(draft && draft.text));
      }
      function show(open) {
        toggle.setAttribute('aria-expanded', String(open));
        if (open || line.hidden || item.closest('.titles-only')) toggle.removeAttribute('aria-describedby');
        else toggle.setAttribute('aria-describedby', line.id);
        item.classList.toggle('core-open', open);
        region.hidden = !open;
        if (open && !area) populate();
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
        if (event.key === 'Escape' && !region.hidden) { toggle.click(); toggle.focus({ preventScroll:true }); }
      };
      if (!draft && selected && !restore) { opened[p.id] = 0; o.saved.coreCurrent = p.id; }
      if (!draft && o.saved.coreCurrent === p.id) o.select(p.i);
      show(!!draft || Object.prototype.hasOwnProperty.call(opened, p.id));
      return item;
    };
  };
})();
