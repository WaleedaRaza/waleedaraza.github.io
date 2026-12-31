/* The same tag vocabulary, order and matching rules serve both lists. */
(function () {
  'use strict';
  var formats = {entry:'Entry', essay:'Essay', post:'Post', video:'Video essay', demo:'Demo', short:'Reel / Short'};
  var coreFormats = {Essay:'essay', Note:'entry', 'Video essay':'video', Demonstration:'demo'};
  var formatWords = /^(?:entry|post|blog post|essay|video essays?|demo|demonstration|reel \/ short)$/;
  function fold(text) {
    return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
      .replace(/['\u2019]/g,'').replace(/(^|\s)#+/g,'$1').trim().replace(/\s+/g,' ');
  }
  // Formats describe the work, including intended treatments. Only a
  // published body, preview or attachment can provide a reader action.
  function of(row) {
    if (!row) return ['entry'];
    if (!row.section) return [Object.hasOwn(coreFormats,row.type) ? coreFormats[row.type] : 'post'];
    var plans = row.planned || [], full = !row.question && !row.previewOnly;
    var result = [];
    if (full && row.body && Object.hasOwn(formats,row.textFormat)) result.push(row.textFormat);
    ['essay','post','video','demo','short'].forEach(function (key) {
      var attached = full && (key === 'video' && row.video || key === 'demo' && row.demo);
      if ((attached || plans.indexOf(key) >= 0) && result.indexOf(key) < 0) result.push(key);
    });
    return result.length ? result : ['entry'];
  }
  function type(row) { return of(row)[0]; }
  function labelFor(row) {
    return of(row).map(function (key) { return formats[key]; }).join(' + ');
  }
  function topics(row) {
    return (row.tags || []).filter(function (tag) { return !formatWords.test(fold(tag)); });
  }
  function publicText(row, fullTexts) {
    var parts = [row.title, labelFor(row), (row.tags || []).join(' ')];
    if (!row.section) parts.push(row.desc, row.corePreview, fullTexts[row.id]);
    else if (!row.question) {
      parts.push(row.excerpt);
      if (!row.previewOnly) parts.push(row.body, (row.links || []).map(function (x) { return x.label; }).join(' '));
    }
    return fold(parts.join(' '));
  }
  function match(row, fullTexts, terms, selected, chosen) {
    if (row.state && row.state !== 'live') return false;
    if (selected.length && !of(row).some(function (key) { return selected.indexOf(key) >= 0; })) return false;
    if (chosen.length && !topics(row).some(function (t) { return chosen.indexOf(fold(t)) !== -1; })) return false;
    if (!terms.length) return true;
    var text = publicText(row, fullTexts);
    return terms.every(function (word) { return text.indexOf(word) >= 0; });
  }
  function metadata(h,row,onTag,extraClass) {
    var format = type(row), key = (row.section ? 'entry:' : 'core:') + row.id;
    var tags = topics(row), more = onTag && onTag.more && onTag.more[key];
    var box = h('div',{class:'writing-meta' + (extraClass ? ' ' + extraClass : ''),'data-writing-key':key},[
      h('span',{class:'writing-format','data-format':format,text:labelFor(row)})
    ]);
    tags.forEach(function (name,i) {
      var title = name.replace(/^#+/,'');
      var el = h(onTag ? 'button' : 'span',{class:'inv-tag',text:'#' + title});
      if (onTag) {
        el.type='button';
        el.setAttribute('data-topic',fold(name));
        el.setAttribute('aria-pressed',String(!!(onTag.pressed && onTag.pressed(name))));
        el.setAttribute('aria-label','Filter by ' + title);
      }
      if (i >= 2 && onTag) {
        el.setAttribute('data-extra','');
        el.hidden = !more;
      }
      box.appendChild(el);
    });
    if (onTag && tags.length > 2) {
      box.appendChild(h('button',{type:'button',class:'tags-more','aria-expanded':String(!!more),
        text:more ? 'Less' : '+' + (tags.length - 2),title:'More tags for ' + row.title}));
    }
    return box;
  }
  window.BlawgFormats = {
    of:of, type:type, labelFor:labelFor, label:function (key) { return formats[key]; },
    topics:topics, meta:metadata, fold:fold, matches:match
  };

  window.BlawgFilters = function (h, fullTexts, pieces, saved, changed) {
    var search = h('input',{type:'search',placeholder:'Search titles and text','aria-label':'Search titles and text',
      'aria-keyshortcuts':'/',autocomplete:'off',enterkeyhint:'search'});
    var bar = h('div',{class:'home-filters',role:'search'},[h('span',{class:'search-mark','aria-hidden':'true'}),search]);
    var status = h('span',{class:'visually-hidden','aria-live':'polite','aria-atomic':'true'});
    var scopes = h('div',{class:'scope-options',role:'group','aria-label':'Show writing'});
    var formatButton = trigger('Formats','type-toggle','format-options');
    var tagButton = trigger('Tags','tag-toggle','tag-options');
    var clearButton = h('button',{class:'reset-filters',type:'button',text:'Clear filters'});
    var active = h('div',{class:'selected-types',role:'group','aria-label':'Active filters'});
    var mobile=window.matchMedia('(max-width:900px)');
    var filters=h('button',{type:'button',class:'filter-toggle','aria-expanded':'false','aria-controls':'filter-options',text:'Filter'});
    var options=h('div',{class:'scope-row',id:'filter-options'},[scopes,formatButton,tagButton,clearButton]);
    var jumps=h('nav',{class:'index-jumps','aria-label':'Jump to writing'},[
      h('a',{href:'#collections',text:'Core Collections'}),h('a',{href:'#entries',text:'Entries'}),filters
    ]);
    var shelf = h('div',{class:'filter-shelf',id:'writing-filters',tabindex:'-1'},[
      jumps,options,active,status
    ]);
    var entries=[], names=new Map(), scope=mobile.matches ? 'all' : saved.scope || 'all';
    filters.onclick=function () {
      var expanded=shelf.classList.toggle('filters-open');
      filters.setAttribute('aria-expanded',String(expanded));
      if (!expanded) dismiss(false);
    };
    var chosen=(saved.topics || []).map(fold);
    var selected=(saved.formats || []).filter(function (key) { return Object.hasOwn(formats,key); });
    // Restore a formerly selected synthetic #Video essay as a format.
    if (chosen.some(function (key) { return /^video essays?$/.test(key); }) && selected.indexOf('video') < 0) selected.push('video');
    chosen=chosen.filter(function (key) { return !formatWords.test(key); });
    var terms=words(saved.query), timer, announceTimer, tagsQuery='', tagsY=0, popup=null;
    var vp=window.visualViewport;
    search.value=saved.query || '';
    tag.more=saved.moreTags || (saved.moreTags={});
    tag.pressed=function (name) { return chosen.indexOf(fold(name)) !== -1; };
    function words(q) { return fold(q).split(' ').filter(Boolean); }
    function filtered() { return !!(terms.length || chosen.length || selected.length); }
    function filterKey() {
      return filtered() || scope !== 'all' ? JSON.stringify([terms,chosen,scope,selected]) : '';
    }
    function register(rows) {
      entries=rows;
      names.clear();
      pieces.concat(entries).forEach(function (r) {
        if (r.state && r.state !== 'live') return;
        topics(r).forEach(function (name) {
          var key=fold(name);
          if (!names.has(key)) names.set(key,name.replace(/^#+/,''));
        });
      });
      if (popup && popup.trigger === tagButton) buildTopics(popup);
      refresh();
    }
    function update() {
      var origin=window.scrollY;
      clearTimeout(timer);
      saved.query=search.value;
      terms=words(saved.query);
      refresh();
      changed(origin);
      if (popup) position();
    }
    function refresh() {
      saved.scope=scope;
      saved.topics=chosen;
      saved.formats=selected;
      Array.prototype.forEach.call(scopes.children,function (b) { b.setAttribute('aria-pressed',String(b.value === scope)); });
      tagButton.classList.toggle('selected',!!chosen.length);
      formatButton.classList.toggle('selected',!!selected.length);
      clearButton.hidden=!filtered();
      filters.classList.toggle('selected',filtered());
      if (popup) {
        popup.list.querySelectorAll('input').forEach(function (el) {
          el.checked=popup.trigger === tagButton ? tag.pressed(el.value) : selected.indexOf(el.value) !== -1;
        });
      }
      if (shelf.parentElement) shelf.parentElement.querySelectorAll('.writing-meta [data-topic]').forEach(function (el) {
        var pressed=String(tag.pressed(el.dataset.topic));
        if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed',pressed);
      });
      showActive();
    }
    function announce(count) {
      clearTimeout(announceTimer);
      if (!filterKey()) { status.textContent=''; return; }
      announceTimer=setTimeout(function () {
        status.textContent=count === 0 ? 'No matches here' : count === 1 ? '1 match' : count + ' matches';
      },160);
    }
    function setScope(value) {
      if (value && value !== scope) { scope=value; update(); }
      return scope;
    }
    function clear() {
      dismiss(false);
      chosen=[]; selected=[]; search.value=''; tagsQuery=''; tagsY=0;
      update();
    }
    function setMember(list,key,on) {
      var i=list.indexOf(key);
      if (i >= 0 && on !== true) list.splice(i,1);
      else if (i < 0 && on !== false) list.push(key);
      update();
    }
    function tag(name,on) { setMember(chosen,fold(name),on); }
    function metadataClick(e) {
      var btn=e.target.closest('.writing-meta button');
      if (!btn || !shelf.parentElement || !shelf.parentElement.contains(btn)) return;
      e.preventDefault();
      var box=btn.closest('.writing-meta');
      if (btn.hasAttribute('data-topic')) { tag(btn.dataset.topic); return; }
      if (!btn.classList.contains('tags-more')) return;
      var open=btn.getAttribute('aria-expanded') !== 'true';
      var extras=box.querySelectorAll('[data-extra]');
      if (open) tag.more[box.dataset.writingKey]=true;
      else delete tag.more[box.dataset.writingKey];
      extras.forEach(function (el) { el.hidden=!open; });
      btn.textContent=open ? 'Less' : '+' + extras.length;
      btn.setAttribute('aria-expanded',String(open));
    }

    // Keep the strip short. Selections beyond the available lines remain removable.
    function activeItems() {
      return selected.map(function (k) { return {label:formats[k],key:k,list:selected}; }).concat(
        chosen.map(function (k) { return {label:'#' + (names.get(k) || k),key:k,list:chosen}; }));
    }
    function removal(item) {
      return h('button',{type:'button',class:item.list===chosen ? 'selected-topic' : 'selected-format',
        'aria-label':'Remove ' + item.label,text:item.label + ' \u00d7'});
    }
    function showActive() {
      var items=activeItems();
      active.hidden=!items.length;
      active.textContent='';
      if (!items.length) return;
      items.forEach(function (it,i) {
        var button=removal(it);
        button.onclick=function () {
          setMember(it.list,it.key,false);
          (active.querySelectorAll('button:not([hidden])')[i] || active.querySelector('button:not([hidden])') || tagButton)
            .focus({preventScroll:true});
        };
        active.appendChild(button);
      });
      var more=trigger('','more-filters','more-options');
      more.onclick=function () {
        var view=openChooser(more,'Active filters','more-options',true);
        if (!view) return;
        function render(i) {
          view.list.textContent='';
          activeItems().forEach(function (it,index) {
            var btn=removal(it);
            btn.onclick=function () {
              setMember(it.list,it.key,false);
              if (active.hidden || active.lastElementChild.hidden) dismiss();
              else { popup.trigger=active.lastElementChild; popup.trigger.setAttribute('aria-expanded','true'); render(index); }
            };
            view.list.appendChild(btn);
          });
          position();
          (view.list.children[i] || view.list.lastChild).focus({preventScroll:true});
        }
        render(0);
      };
      active.appendChild(more);
      fitActive();
    }
    function fitActive() {
      if (active.hidden || !active.isConnected) return;
      var buttons=active.children, more=active.lastChild, count=buttons.length-1;
      more.hidden=true;
      var phone=window.innerWidth<600;
      for (var i=0;i<count;i++) buttons[i].hidden=phone && i>0;
      var shown=phone ? 1 : count;
      var top=buttons[0].offsetTop;
      var line=buttons[0].offsetHeight;
      if (!phone) while (shown>1 && buttons[shown-1].offsetTop>=top+2*line) buttons[--shown].hidden=true;
      if (shown === count) return;
      more.hidden=false;
      more.textContent='+'+(count-shown)+' filters';
      while (!phone && shown>1 && more.offsetTop>=top+2*line) {
        buttons[--shown].hidden=true;
        more.textContent='+'+(count-shown)+' filters';
      }
    }
    function trigger(label,cls,id) {
      return h('button',{type:'button',class:cls,text:label,'aria-haspopup':'dialog','aria-controls':id,'aria-expanded':'false'});
    }
    [['all','All'],['core','Core Collections'],['entries','Entries']].forEach(function (pair) {
      var btn=h('button',{type:'button',class:'scope-choice',value:pair[0],text:pair[1]});
      btn.onclick=function () { setScope(btn.value); };
      scopes.appendChild(btn);
    });
    clearButton.onclick=function () {
      clear();
      (mobile.matches ? filters : scopes.querySelector('[aria-pressed=true]')).focus({preventScroll:true});
    };
    search.oninput=function () {
      clearTimeout(timer);
      timer=setTimeout(update,100);
    };
    search.onkeydown=function (e) {
      if (e.key === 'Enter') { e.preventDefault(); update(); shelf.scrollIntoView({block:'start'}); }
      if (e.key === 'Escape') { e.preventDefault(); search.value=''; update(); }
    };
    function keydown(e) {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (popup && e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); dismiss(); return;
      }
      if (e.key !== '/' || popup || !bar.isConnected || document.querySelector('dialog[open],#menu.on')) return;
      if (e.target.isContentEditable || (e.target.closest && e.target.closest('input,textarea,select,[role=textbox]'))) return;
      e.preventDefault();
      search.focus({preventScroll:true}); search.select();
    }

    // Nonmodal on desktop so one outside click still activates the underlying control.
    // A narrow or short viewport uses a native modal sheet with the same choices.
    function geometry(button) {
      var width=vp ? vp.width : document.documentElement.clientWidth;
      var height=vp ? vp.height : window.innerHeight;
      var top=vp ? vp.offsetTop : 0, left=vp ? vp.offsetLeft : 0;
      var anchor=button.getBoundingClientRect();
      return {width:width,height:height,top:top,left:left,anchor:anchor,space:top+height-anchor.bottom-17};
    }
    function position() {
      if (!popup) return;
      var panel=popup.panel, g=geometry(popup.trigger);
      var sheet=popup.forced || g.width<480 || g.space<240;
      if (sheet !== popup.sheet) {
        var activeElement=document.activeElement;
        var focused=panel.contains(activeElement);
        var scroll=popup.list.scrollTop;
        if (panel.open) panel.close();
        popup.sheet=sheet;
        panel.classList.toggle('is-sheet',sheet);
        if (sheet) panel.showModal();
        else panel.show();
        if (focused) activeElement.focus({preventScroll:true});
        popup.list.scrollTop=scroll;
      }
      var style=panel.style;
      var width=Math.min(g.width-24,popup.trigger===formatButton ? 236 : 365);
      style.width=(sheet ? Math.min(g.width,480) : width)+'px';
      style.maxHeight=(sheet ? g.height*.72 : Math.min(480,g.height*.64,g.space))+'px';
      style.left=(sheet ? g.left + Math.max(0,(g.width-480)/2) :
        Math.max(g.left+12,Math.min(g.left+g.width-width-12,g.anchor.left)))+'px';
      style.top=(sheet ? g.top+g.height-panel.offsetHeight : g.anchor.bottom+5)+'px';
      panel.classList.toggle('compact',g.height<410);
      if (sheet) style.top=(g.top+g.height-panel.offsetHeight)+'px';
    }
    function dismiss(restore) {
      if (!popup) return;
      var view=popup;
      popup=null;
      if (view.trigger === tagButton) tagsY=view.list.scrollTop;
      view.trigger.setAttribute('aria-expanded','false');
      view.panel.close();
      view.panel.remove();
      if (restore !== false) (view.trigger.isConnected && !view.trigger.hidden ? view.trigger : tagButton)
        .focus({preventScroll:true});
    }
    function outside(e) {
      if (!popup || popup.panel.contains(e.target) || popup.trigger.contains(e.target)) return;
      if (!popup.sheet) dismiss(false);
    }
    function openChooser(button,title,id,forceSheet) {
      var closing=popup && popup.trigger === button;
      dismiss(false);
      if (closing) return;
      var g=geometry(button);
      if (!forceSheet && g.width>=480 && g.space<312 && g.anchor.top>g.top+120) shelf.scrollIntoView({block:'start'});
      var list=h('div',{class:'picker-list'+(button===tagButton?' tag-options':'')});
      var done=h('button',{class:'picker-done',type:'button',text:'Done'});
      var heading=h('div',{class:'picker-heading'},[h('strong',{text:title}),done]);
      var panel=h('dialog',{id:id,class:'blawg-chooser '+id,'aria-label':title},[heading,list]);
      // Insert just after the trigger for normal desktop Tab order.
      if (id==='more-options') active.after(panel);
      else button.after(panel);
      button.setAttribute('aria-expanded','true');
      popup={panel:panel,trigger:button,list:list,forced:forceSheet};
      done.onclick=function () { dismiss(); };
      panel.oncancel=function (e) { e.preventDefault(); dismiss(); };
      panel.onclick=function (e) {
        if (e.target!==panel) return;
        var r=panel.getBoundingClientRect();
        if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dismiss();
      };
      if (forceSheet) position();
      return popup;
    }
    function choice(label,name,on,selected) {
      var input=h('input',{type:'checkbox',value:name,'aria-label':label});
      input.checked=selected;
      input.onchange=function () { on(name,input.checked); };
      return h('label',{class:'picker-choice '+(Object.hasOwn(formats,name) && label===formats[name] ? 'format-choice':'tag-choice')},
        [input,h('span',{text:label})]);
    }
    formatButton.onclick=function () {
      var view=openChooser(formatButton,'Formats','format-options');
      if (!view) return;
      var totals={};
      Object.keys(formats).forEach(function(key){totals[key]=0;});
      var pool=scope==='entries' ? entries : scope==='core' ? pieces : pieces.concat(entries);
      pool.forEach(function (row) {
        if (match(row,fullTexts,terms,[],chosen)) of(row).forEach(function(key){totals[key]++;});
      });
      Object.keys(formats).forEach(function (key) {
        var label=choice(formats[key],key,function (id,on) { setMember(selected,id,on); },selected.indexOf(key)!==-1);
        label.setAttribute('data-format',key);
        label.appendChild(h('span',{class:'format-count','aria-hidden':'true',text:totals[key]}));
        view.list.appendChild(label);
      });
      position();
      view.list.querySelector('input').focus({preventScroll:true});
    };
    function buildTopics(view) {
      var list=view.list, y=list.scrollTop;
      list.textContent='';
      var keys=Array.from(names.keys()).sort(function (a,b) { return a.localeCompare(b); });
      keys.forEach(function (key) {
        var title=names.get(key), row=choice('#'+title,title,tag,tag.pressed(title));
        row.dataset.name=key;
        list.appendChild(row);
      });
      var empty=h('p',{class:'picker-empty',text:'No matching tags '});
      var clearQuery=h('button',{type:'button',text:'Clear search'});
      empty.appendChild(clearQuery);
      list.appendChild(empty);
      var find=view.find;
      function filterTags() {
        tagsQuery=find.value;
        var terms=words(tagsQuery), found=false;
        list.querySelectorAll('label').forEach(function (row) {
          row.hidden=!terms.every(function (word) { return row.dataset.name.indexOf(word)!==-1; });
          if (!row.hidden) found=true;
        });
        empty.hidden=found;
        list.scrollTop=0;
        position();
      }
      clearQuery.onclick=function () { find.value=''; filterTags(); find.focus({preventScroll:true}); };
      find.oninput=filterTags;
      filterTags();
      list.scrollTop=y;
    }
    tagButton.onclick=function () {
      var view=openChooser(tagButton,'Tags','tag-options');
      if (!view) return;
      view.find=h('input',{type:'search',class:'find-tag',placeholder:'Find a tag','aria-label':'Find a tag',autocomplete:'off'});
      view.find.value=tagsQuery;
      view.list.before(view.find);
      buildTopics(view);
      view.list.scrollTop=tagsY;
      view.find.focus({preventScroll:true});
    };
    function sections(button,options,jump) {
      var view=openChooser(button,'Sections','section-options',true);
      if (!view) return;
      options.forEach(function (opt) {
        var pick=h('button',{type:'button',text:opt.label,'aria-current':opt.current?'location':null});
        pick.onclick=function () { dismiss(false); jump(opt.value); };
        view.list.appendChild(pick);
      });
      position();
      var current=view.list.querySelector('[aria-current]') || view.list.firstChild;
      if (current) { current.focus({preventScroll:true}); current.scrollIntoView({block:'nearest'}); }
    }
    function resize() {
      if (mobile.matches && scope!=='all') setScope('all');
      search.placeholder=window.innerWidth<480 ? 'Search' : 'Search titles and text';
      fitActive(); position();
    }
    function onScroll() { if (popup) position(); }
    document.addEventListener('keydown',keydown,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    document.addEventListener('click',metadataClick);
    window.addEventListener('scroll',onScroll,{passive:true});
    window.addEventListener('resize',resize);
    if (vp) { vp.addEventListener('scroll',position); vp.addEventListener('resize',position); }
    register([]);
    requestAnimationFrame(resize);
    return {
      bar:bar,shelf:shelf,register:register,tag:tag,clear:clear,filterKey:filterKey,filtered:filtered,
      refresh:refresh, scope:setScope, setScope:setScope, announce:announce, sections:sections, dismiss:dismiss,
      menuOpen:function () { return !!popup; },
      entryCount:function () { return entries.length; },
      matches:function (text, tags, row) {
        return match(row || {title:text,tags:tags},fullTexts,terms,selected,chosen);
      },
      destroy:function () {
        dismiss(false); clearTimeout(timer); clearTimeout(announceTimer);
        document.removeEventListener('keydown',keydown,true);
        document.removeEventListener('pointerdown',outside,true);
        document.removeEventListener('focusin',outside);
        document.removeEventListener('click',metadataClick);
        window.removeEventListener('scroll',onScroll);
        window.removeEventListener('resize',resize);
        if (vp) { vp.removeEventListener('scroll',position); vp.removeEventListener('resize',position); }
        bar.remove();
      }
    };
  };
}());
