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
  /* o.piece(id) returns the URL of a shown piece. o.ghost(id) is true for a piece that exists and is not shown: its words print as a
     link that opens a small card. With neither, the words print plain (o.flag marks them, for the editor). */
  function render(md, o) {
    var lines = String(md || '').replace(/\r\n?/g, '\n').split('\n'), out = [], para = [], list = null, quote = [];
    function flushP() { if (para.length) { out.push('<p>' + inline(para.join(' '), o) + '</p>'); para = []; } }
    function flushL() { if (list) { out.push('<' + list.t + '>' + list.items.map(function (x) { return '<li>' + inline(x, o) + '</li>'; }).join('') + '</' + list.t + '>'); list = null; } }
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
      if ((m = l.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); var n = Math.min(4, m[1].length + 1); out.push('<h' + n + '>' + inline(m[2], o) + '</h' + n + '>'); return; }
      if (/^(\*\s*\*\s*\*|-{3,})\s*$/.test(l)) { flushP(); flushL(); out.push('<hr>'); return; }
      if ((m = l.match(/^\s*([-*]|\d+\.)\s+(.*)$/))) { flushP(); var t = /\d/.test(m[1]) ? 'ol' : 'ul'; if (!list || list.t !== t) { flushL(); list = { t: t, items: [] }; } list.items.push(m[2]); return; }
      flushL(); para.push(l.trim());
    });
    flushT(); flushP(); flushL(); flushQ();
    return out.join('\n');
  }
  window.BlawgMD = { render: render, inline: inline };
})();
