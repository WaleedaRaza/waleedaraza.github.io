/* One search and one tag vocabulary for both parts of the index.
   Scope and entry types narrow a selection. Selecting a new tag starts across all writing. */
(function () {
  'use strict';
  function folded(s) {
    return String(s || '').toLowerCase().replace(/['\u2019]/g, '').replace(/\s+/g, ' ').trim();
  }
  window.BlawgFilters = function (h, sections, pieces, saved, changed) {
    var chosen = saved.topics || [], types = saved.types || [], scope = saved.scope || 'all';
    var words = folded(saved.query).split(' '), labels = [], expanded = !!saved.allTags;
    var search = h('input', {type:'search', placeholder:'Search titles and text', 'aria-label':'Search titles and text', autocomplete:'off'});
    search.value = saved.query || '';
    var bar = h('div', {class:'home-filters',role:'search'}, [h('span',{class:'search-mark','aria-hidden':'true'}), search]);
    var reset = h('button',{type:'button',class:'reset-filters',text:'Clear', 'aria-label':'Clear all filters'});
    var scopes = h('div',{class:'scope-options',role:'group','aria-label':'Show writing'});
    var typeToggle = h('button',{type:'button',class:'type-toggle',text:'Entry type','aria-controls':'type-options'});
    var typeList = h('div',{class:'type-options',id:'type-options',role:'group','aria-label':'Entry types'});
    var typeBox = h('div',{class:'type-picker'},[typeToggle,typeList]);
    var active = h('div',{class:'selected-types'});
    var checks = h('div',{class:'tag-options',id:'tag-options'});
    var all = h('button',{type:'button',class:'tag-toggle','aria-controls':'tag-options'});
    var tags = h('div',{class:'tag-row',role:'group','aria-label':'Tags. Match any selected tag.'},[checks,all]);
    var shelf = h('div',{class:'filter-shelf',id:'writing-filters',tabindex:'-1'},[
      h('div',{class:'scope-row'},[scopes,typeBox,reset]),active,tags
    ]);

    function filterKey() {
      return (words[0] || chosen.length || scope !== 'all' || types.length) ?
        JSON.stringify([words, chosen, scope, types]) : '';
    }
    function showTypes(open) {
      typeList.hidden = !open;
      typeToggle.setAttribute('aria-expanded', String(open));
    }
    function outside(e) {
      // Clicking a checkbox label can briefly move focus to its focusable ancestor.
      if (e.type === 'focusin' && e.target === shelf) return;
      if (!typeBox.contains(e.target)) showTypes(false);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    typeToggle.onclick = function () {
      showTypes(typeList.hidden);
      if (!typeList.hidden) shelf.scrollIntoView({block:'start'});
    };
    showTypes(false);
    function selectType(name) {
      if (types.indexOf(name) === -1) types.push(name);
      else types = types.filter(function (t) { return t !== name; });
      scope = 'entries';
      update();
    }
    sections.forEach(function (name) {
      var input = h('input',{type:'checkbox',value:name});
      input.onchange = function () { selectType(name); };
      typeList.appendChild(h('label',{},[input,h('span',{text:name})]));
    });
    [['all','All'],['core','Core Collections'],['entries','Entries']].forEach(function (pair) {
      var btn = h('button',{type:'button',class:'scope-choice',value:pair[0],text:pair[1]});
      btn.onclick = function () {
        scope = btn.value; types = [];
        showTypes(false);
        update();
      };
      scopes.appendChild(btn);
    });
    function refresh() {
      saved.scope = scope; saved.types = types; saved.topics = chosen;
      reset.hidden = !filterKey();
      Array.prototype.forEach.call(scopes.children, function (b) {
        b.setAttribute('aria-pressed', String(scope === b.value));
      });
      active.textContent = ''; active.hidden = !types.length;
      typeToggle.classList.toggle('selected', !!types.length);
      Array.prototype.forEach.call(typeList.querySelectorAll('input'), function (input) {
        input.checked = types.indexOf(input.value) !== -1;
        if (!input.checked) return;
        var remove = h('button',{type:'button',text:input.value + ' ×','aria-label':'Remove ' + input.value});
        remove.onclick = function () { selectType(input.value); typeToggle.focus({preventScroll:true}); };
        active.appendChild(remove);
      });
    }
    // Capture the old offset before a new filter row changes the layout.
    function update(y) {
      var origin = y == null ? window.scrollY : y;
      refresh(); changed(origin);
    }
    function showTags(open) {
      expanded = saved.allTags = open;
      var limit = window.innerWidth < 550 ? 3 : window.innerWidth < 880 ? 5 : 9;
      var ordered = open ? labels.slice().sort(function (a,b) { return a.textContent.localeCompare(b.textContent); }) : labels;
      ordered.forEach(function (label, i) {
        label.hidden = !open && i >= limit && !label.firstChild.checked;
        checks.appendChild(label);
      });
      all.hidden = labels.length <= limit;
      all.textContent = open ? 'Fewer tags' : 'All tags';
      all.setAttribute('aria-expanded', String(open));
      tags.classList.toggle('expanded', open);
      if (!open) checks.scrollTop = 0;
    }
    function tag(name, on) {
      var key = folded(name), origin = window.scrollY;
      chosen = chosen.filter(function (t) { return t !== key; });
      if (on !== false) { chosen.push(key); scope = 'all'; types = []; }
      labels.forEach(function (el) {
        var input = el.firstChild;
        input.checked = chosen.indexOf(folded(input.value)) !== -1;
        if (input.checked) el.hidden = false;
      });
      update(origin);
    }
    function register(entries) {
      var index = Object.create(null);
      pieces.concat(entries).forEach(function (row) {
        (row.tags || []).forEach(function (name) {
          var key = folded(name);
          if (!index[key]) index[key] = {label:name, count:0};
          index[key].count++;
        });
      });
      var keys = Object.keys(index).sort(function (a,b) { return index[b].count - index[a].count || a.localeCompare(b); });
      checks.textContent = '';
      tags.hidden = !keys.length;
      labels = keys.map(function (key) {
        var input = h('input',{type:'checkbox',value:index[key].label});
        input.checked = chosen.indexOf(key) !== -1;
        input.onchange = function () { tag(input.value,input.checked); };
        return h('label',{class:'tag-choice'},[input,h('span',{text:input.value})]);
      });
      showTags(expanded);
    }
    function clear() {
      scope = 'all'; chosen = []; types = []; words = ['']; saved.query = search.value = '';
      labels.forEach(function (el) { el.firstChild.checked = false; });
      showTypes(false); showTags(false); update();
    }
    reset.onclick = clear;
    search.oninput = function () {
      saved.query = search.value;
      words = folded(search.value).split(' ');
      update();
    };
    search.onkeydown = function (e) {
      if (e.key === 'Enter') {
        shelf.scrollIntoView({block:'start'}); shelf.focus({preventScroll:true});
      }
    };
    all.onclick = function () {
      showTags(!expanded);
      if (expanded) shelf.scrollIntoView({block:'start'});
    };
    shelf.onkeydown = function (e) {
      if (e.key !== 'Escape') return;
      if (!typeList.hidden) { showTypes(false); typeToggle.focus(); }
      else if (expanded) { showTags(false); all.focus(); }
    };
    function resize() { showTags(expanded); }
    window.addEventListener('resize',resize);
    refresh(); register([]);
    return {
      bar:bar, shelf:shelf, register:register, tag:tag, clear:clear, filterKey:filterKey,
      types:function () { return types; },
      filtered:function () { return !!filterKey(); },
      matches:function (text, topics) {
        if (chosen.length && !(topics || []).some(function (t) { return chosen.indexOf(folded(t)) !== -1; })) return false;
        if (!words[0]) return true;
        var haystack = folded(text + ' ' + (topics || []).join(' '));
        return words.every(function (word) { return haystack.indexOf(word) !== -1; });
      },
      destroy:function () {
        document.removeEventListener('pointerdown',outside);
        document.removeEventListener('focusin',outside);
        window.removeEventListener('resize',resize);
        bar.remove();
      }
    };
  };
}());

