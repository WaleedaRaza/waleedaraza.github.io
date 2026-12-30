/* A small, safe Markdown renderer for blawg bodies: headings, paragraphs, bold, italic, ==highlight==, code, links, images, quotes, lists, rules, tables.
   Everything is escaped first; only these constructs become HTML. Links and images accept http(s), relative and # targets only. */
(function () {
  'use strict';
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function safeUrl(u) { u = String(u).trim(); return /^(https?:\/\/|\/|\.\.?\/|#|[a-z0-9_-]+(\/|\.))/i.test(u) && !/^javascript:/i.test(u) ? u : '#'; }
  function inline(s, o) {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, a, u) { return '<img alt="' + a + '" src="' + esc(safeUrl(u.replace(/&amp;/g, '&'))) + '" loading="lazy">'; });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, a, u) {
      var pm = /^piece:([a-z0-9-]+)$/.exec(u);
      if (pm) { var ph = o && o.piece ? o.piece(pm[1]) : null; if (ph) return '<a class="plink" href="' + esc(ph) + '">' + a + '</a>';
        /* a piece that is not out yet: the words still show as a link, and a tap says what it is */
        if (o && o.ghost && o.ghost(pm[1])) return '<a class="plink off" href="#" role="button" data-pk="' + pm[1] + '">' + a + '</a>';
        return o && o.flag ? '<span class="pbad" title="no piece has the id ' + pm[1] + '">' + a + '</span>' : a; }
      var x = safeUrl(u.replace(/&amp;/g, '&')); return '<a' + (/^https?:/.test(x) ? ' class="xl" target="_blank" rel="noopener"' : '') + ' href="' + esc(x) + '">' + a + '</a>'; });
    s = s.replace(/(^|[^=\w])==([^=\s](?:[^=]*[^=\s])?)==(?![=\w])/g, '$1<mark>$2</mark>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>');
    return s;
  }
  /* Only known presets or RGB hex values become CSS. The reader, plain HTML
     and editor use the same rules for headings and bullet markers. */
  var bullets = {
    shape: { dot: '●', ring: '○', square: '■', diamond: '◆', star: '✦', arrow: '→', plus: '+', dash: '–' },
    color: { ink: 'inherit', orange: 'var(--orange,#ff6b35)', teal: 'var(--teal,#00d4aa)', blue: '#6088cf', plum: '#b06caf' },
    size: { small: '.65em', normal: '.88em', large: '1.22em' }
  };
  function color(value) {
    if (Object.prototype.hasOwnProperty.call(bullets.color, value)) return bullets.color[value];
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : null;
  }
  function headingColor(text) {
    var m = /^\{([^}\s]+)\}(?:[ \t]+|$)/.exec(text);
    return m && color(m[1]) ? { prefix: m[0], color: m[1] } : null;
  }
  function heading(level, text, renderText) {
    // Reserve h1 for the piece title and keep existing heading levels.
    if (level < 4) level++;
    var tint = headingColor(text);
    var attr = tint ? ' style="color:' + color(tint.color) + '"' : '';
    return '<h' + level + attr + '>' + renderText(tint ? text.slice(tint.prefix.length) : text) + '</h' + level + '>';
  }
  function bullet(text) {
    var m = /^\{([a-z]+) ([^}\s]+) ([a-z]+)\}(?:[ \t]+|$)/.exec(text);
    if (!m || !Object.prototype.hasOwnProperty.call(bullets.shape, m[1]) ||
        !color(m[2]) ||
        !Object.prototype.hasOwnProperty.call(bullets.size, m[3])) return null;
    return { prefix: m[0], shape: m[1], color: m[2], size: m[3] };
  }
  function listItem(text, ordered, renderText) {
    var b = !ordered && bullet(text);
    if (!b) return '<li>' + renderText(text) + '</li>';
    return '<li style="list-style:none"><span aria-hidden="true" style="display:inline-block;width:1.45em;margin-left:-1.45em;text-align:center;color:' +
      color(b.color) + '"><span style="font-size:' + bullets.size[b.size] + ';line-height:0">' +
      bullets.shape[b.shape] + '</span></span>' + renderText(text.slice(b.prefix.length)) + '</li>';
  }
  /* o.piece(id) returns the URL of a shown piece. o.ghost(id) is true for a piece that exists and is not shown: its words print as a
     link that opens a small card. With neither, the words print plain (o.flag marks them, for the editor). */
  function render(md, o) {
    var lines = String(md || '').replace(/\r\n?/g, '\n').split('\n'), out = [], para = [], list = null, quote = [];
    function flushP() { if (para.length) { out.push('<p>' + inline(para.join(' '), o) + '</p>'); para = []; } }
    function flushL() { if (list) { out.push('<' + list.t + '>' + list.items.map(function (x) {
      return listItem(x, list.t === 'ol', function (s) { return inline(s, o); });
    }).join('') + '</' + list.t + '>'); list = null; } }
    function flushQ() { if (quote.length) { out.push('<blockquote>' + render(quote.join('\n'), o) + '</blockquote>'); quote = []; } }
    /* a table: a row of cells between | marks, then a |---|---| row, then more rows. Without that second row the lines stay plain text. */
    function cells(l) { l = l.trim().replace(/^\|/, '').replace(/\|$/, ''); var out2 = [], cur = '';
      for (var k = 0; k < l.length; k++) { var ch = l.charAt(k); if (ch === '\\' && l.charAt(k + 1) === '|') { cur += '|'; k++; } else if (ch === '|') { out2.push(cur.trim()); cur = ''; } else cur += ch; }
      out2.push(cur.trim()); return out2; }   /* no regex lookbehind here: browsers without it could not load this file at all */
    function isSep(l) { return l != null && /\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l); }
    function flushT() { if (!tbl) return; var al = tbl.al, n = tbl.head.length;
      function row(cs, tag) { var o2 = '<tr>'; for (var k = 0; k < n; k++) o2 += '<' + tag + (al[k] ? ' style="text-align:' + al[k] + '"' : '') + '>' + inline(cs[k] || '', o) + '</' + tag + '>'; return o2 + '</tr>'; }
      out.push('<div class="tblw"><table><thead>' + row(tbl.head, 'th') + '</thead><tbody>' + tbl.rows.map(function (r) { return row(r, 'td'); }).join('') + '</tbody></table></div>'); tbl = null; }
    var tbl = null, skip = false;
    lines.forEach(function (l, li) {
      var m;
      if (skip) { skip = false; return; }
      if (tbl) { if (l.trim() && /\|/.test(l)) { tbl.rows.push(cells(l)); return; } flushT(); }
      if (/\|/.test(l) && l.trim() && isSep(lines[li + 1]) && cells(l).length === cells(lines[li + 1]).length) { flushP(); flushL(); flushQ();
        tbl = { head: cells(l), rows: [], al: cells(lines[li + 1]).map(function (c) { return /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''; }) }; skip = true; return; }
      if (/^>\s?/.test(l)) { flushP(); flushL(); quote.push(l.replace(/^>\s?/, '')); return; } else flushQ();
      if (!l.trim()) { flushP(); flushL(); return; }
      if ((m = l.match(/^(#{1,6})\s+(.*)$/))) {
        flushP(); flushL();
        out.push(heading(m[1].length, m[2], function (s) { return inline(s, o); }));
        return;
      }
      if (/^(\*\s*\*\s*\*|-{3,})\s*$/.test(l)) { flushP(); flushL(); out.push('<hr>'); return; }
      if ((m = l.match(/^\s*([-*]|\d+\.)\s+(.*)$/))) { flushP(); var t = /\d/.test(m[1]) ? 'ol' : 'ul'; if (!list || list.t !== t) { flushL(); list = { t: t, items: [] }; } list.items.push(m[2]); return; }
      flushL(); para.push(l.trim());
    });
    flushT(); flushP(); flushL(); flushQ();
    return out.join('\n');
  }
  var api = { render: render, inline: inline, bullets: bullets, bullet: bullet, listItem: listItem,
    color: color, headingColor: headingColor, heading: heading };
  if (typeof window !== 'undefined') window.BlawgMD = api;
  else globalThis.BlawgMD = api;
})();
