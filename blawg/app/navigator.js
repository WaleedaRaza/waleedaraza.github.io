/* The desktop position persists independently of the appearance preferences. */
(function () {
  'use strict';
  function byId(id) { return document.getElementById(id); }
  var bar = byId('bar'), map = byId('mapbtn'), html = document.documentElement;
  if (!bar || !map) return;
  var standalone = document.body.classList.contains('standalone');
  var home = standalone ? '../' : '', articleSections = [];
  if (standalone) {
    try {
      var sections = JSON.parse(document.body.getAttribute('data-sections'));
      if (Array.isArray(sections)) articleSections = sections;
    } catch (e) {}
  }

  var nav = document.createElement('nav');
  nav.id = 'reader-nav';
  nav.setAttribute('aria-label', 'Quick navigation');
  nav.innerHTML =
    '<div class="nav-row">' +
      '<button type="button" id="nav-grip" title="Drag or use arrow keys to move. Click to switch sides. Escape resets." aria-label="Move navigator with arrow keys or switch sides" aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft Escape">::</button>' +
      '<button type="button" id="nav-jump" aria-controls="nav-terminal" aria-expanded="false" aria-label="Terminal and appearance" title="Terminal and appearance">&lt;*&gt;</button>' +
      '<a href="'+home+'#hi">Hi</a><a href="'+home+'#collections" aria-label="Core Collections">Core</a>' +
      '<button type="button" id="nav-entries" aria-controls="nav-links" aria-expanded="false">Entries</button>' +
      '<button type="button" id="nav-theme" role="switch" aria-label="Paper theme"><span aria-hidden="true"></span></button>' +
    '</div>' +
    '<div hidden id="nav-links" class="nav-pane"><a href="'+home+'#entries">Entries</a></div>' +
    '<div hidden id="nav-terminal" class="nav-pane">' +
      '<div class="nav-title"><span>guest@waleedraza <b>~/blawg</b></span><button type="button" id="nav-close" aria-label="Collapse terminal" title="Collapse terminal">&minus;</button></div>' +
      '<div class="nav-output"><button type="button" id="nav-quote" title="Next quote" aria-label="Next quote">&gt;</button><span id="nav-copy"></span></div>' +
      '<div class="nav-settings">' +
        '<div class="nav-modes" role="group" aria-label="Reading theme"><button type="button" id="nav-dark">Dark</button><button type="button" id="nav-paper">Paper</button></div>' +
        '<div class="nav-colors"></div>' +
        '<div class="nav-prefs"><label><input type="checkbox" id="nav-grain">Grain</label><label><input type="checkbox" id="nav-motion">Motion</label></div>' +
        '<div hidden id="nav-contrast" role="status"></div>' +
        '<div class="nav-resets"><button type="button" id="nav-reset">Reset appearance</button><button type="button" id="nav-position">Reset position</button></div>' +
      '</div>' +
      '<div class="nav-foot"><a href="'+home+'../">Portfolio</a><a href="'+home+'#map" id="nav-map">Map</a><label>Style <select id="nav-style" aria-label="Terminal style"></select></label></div>' +
    '</div>';
  bar.parentNode.insertBefore(nav, bar.nextSibling);
  var grip = byId('nav-grip'), jump = byId('nav-jump'), entries = byId('nav-entries'),
    terminal = byId('nav-terminal'), links = byId('nav-links'), theme = byId('nav-theme'),
    styles = byId('nav-style'), grain = byId('nav-grain'), motion = byId('nav-motion'),
    output = byId('nav-copy'), pane = null;

  // A new line from the portfolio on each open. Never loop behind a reader.
  var quotes = [
    '“If you know the Way broadly, you will see it in everything.” — Miyamoto Musashi',
    '“In the depths of winter, I finally learned that within me there lay an invincible summer.” — Albert Camus',
    '“Where all think alike, no one thinks very much.” — Walter Lippmann',
    '“The tree that would grow to heaven must send its roots to hell.” — Carl Jung'
  ], quote = -1, timer;
  function typeLine() {
    clearTimeout(timer);
    quote = (quote + 1) % quotes.length;
    var line = quotes[quote], n = motion.checked ? 0 : line.length;
    function type() {
      output.textContent = line.slice(0, ++n);
      if (n < line.length) timer = setTimeout(type, 20);
    }
    type();
  }
  byId('nav-quote').onclick = typeLine;

  var os = window.matchMedia('(prefers-reduced-motion: reduce)');
  var defaults = {
    dark:  { ink:'#ececf2', paper:'#000000', accent:'#ff6b35', link:'#00d4aa' },
    paper: { ink:'#1a2120', paper:'#f8f5ee', accent:'#ab430e', link:'#006557' }
  };
  var vars = { ink:'--ink', paper:'--bg', accent:'--orange', link:'--teal' };
  var prefs = {}, mode = 'dark';
  try {
    if (localStorage.getItem('blawg-theme') === 'paper') mode = 'paper';
    var stored = JSON.parse(localStorage.getItem('blawg-appearance'));
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) prefs = stored;
  } catch (e) {}
  function save() {
    try {
      localStorage.setItem('blawg-theme', mode);
      localStorage.setItem('blawg-appearance', JSON.stringify(prefs));
    } catch (e) {}
  }
  ['BLAWG','DOS','Win95','XP','PlayStation','Aqua','Monterey','Ubuntu','Mint','C64','Amiga'].forEach(function (name) {
    styles.add(new Option(name, name.toLowerCase()));
  });
  styles.value = prefs.style || 'blawg';
  if (!styles.value) styles.value = 'blawg';
  Object.keys(vars).forEach(function (key) {
    var label = document.createElement('label'), color = document.createElement('input');
    color.type = 'color';
    color.id = 'nav-color-' + key;
    label.appendChild(color);
    label.appendChild(document.createTextNode(key === 'link' ? 'Links' : key.charAt(0).toUpperCase() + key.slice(1)));
    nav.querySelector('.nav-colors').appendChild(label);
    color.oninput = function () {
      if (/^#[0-9a-f]{6}$/i.test(color.value)) {
        prefs[mode][key] = color.value;
        apply();
      }
    };
    color.onchange = function () { color.oninput(); save(); };
  });
  function mix(bg, ink, ratio) {
    return 'rgb(' + [1,3,5].map(function (n) {
      var a = parseInt(bg.substr(n,2),16), b = parseInt(ink.substr(n,2),16);
      return Math.round(a + (b - a) * ratio);
    }).join(',') + ')';
  }
  function luminance(hex) {
    return [1,3,5].reduce(function (sum,i,k) {
      var v = parseInt(hex.substr(i,2),16)/255;
      return sum + [0.2126,0.7152,0.0722][k] * (v<=0.04045 ? v/12.92 : Math.pow((v+0.055)/1.055,2.4));
    },0);
  }
  function checkContrast(bg) {
    var warning=byId('nav-contrast'), base=luminance(bg);
    var low=Object.keys(vars).filter(function (key) {
      if (key==='paper') return false;
      var tone=luminance(byId('nav-color-'+key).value);
      return (Math.max(tone,base)+.05)/(Math.min(tone,base)+.05)<4.5;
    });
    warning.hidden=!low.length;
    warning.textContent=low.length ? 'Low contrast on this background for '+low.join(', ')+'.' : '';
    if (pane) fit();
  }
  function apply() {
    var paper = mode === 'paper', values = prefs[mode], palette = defaults[mode];
    if (!values || typeof values !== 'object' || Array.isArray(values)) values = prefs[mode] = {};
    html.setAttribute('data-reader-theme', mode);
    nav.setAttribute('data-terminal', styles.value);
    theme.setAttribute('aria-checked', String(paper));
    theme.title = paper ? 'Switch to dark theme' : 'Switch to paper theme';
    byId('nav-paper').setAttribute('aria-pressed', String(paper));
    byId('nav-dark').setAttribute('aria-pressed', String(!paper));
    Object.keys(vars).forEach(function (key) {
      var val = typeof values[key] === 'string' && /^#[0-9a-f]{6}$/i.test(values[key]) ? values[key] : palette[key];
      var input = byId('nav-color-' + key);
      if (input.value !== val) input.value = val;
      if (val === palette[key]) html.style.removeProperty(vars[key]);
      else html.style.setProperty(vars[key], val);
    });
    var bg = byId('nav-color-paper').value, ink = byId('nav-color-ink').value;
    var custom = bg !== palette.paper || ink !== palette.ink;
    var blends = { '--ink2':0.78, '--ink3':0.62, '--line':0.14, '--line2':0.28, '--card':0.05 };
    Object.keys(blends).forEach(function (key) {
      if (custom) html.style.setProperty(key, mix(bg, ink, blends[key]));
      else html.style.removeProperty(key);
    });
    checkContrast(bg);
    html.setAttribute('data-reader-custom', custom ? 'yes' : 'no');
    html.setAttribute('data-reader-links', byId('nav-color-link').value !== palette.link ? 'custom' : 'default');
    grain.checked = prefs.grain !== false;
    motion.disabled = os.matches;
    motion.parentNode.title = os.matches ? 'Reduced motion is on in your system settings' : '';
    motion.checked = !os.matches && prefs.motion !== false;
    html.setAttribute('data-reader-grain', grain.checked ? 'on' : 'off');
    html.setAttribute('data-reader-motion', motion.checked ? 'on' : 'off');
    if (!motion.checked && quote >= 0) { clearTimeout(timer); output.textContent = quotes[quote]; }
    document.dispatchEvent(new Event('blawg-appearance'));
  }
  function change(next) { mode = next; apply(); save(); }
  theme.onclick = function () { change(mode === 'dark' ? 'paper' : 'dark'); };
  byId('nav-dark').onclick = function () { change('dark'); };
  byId('nav-paper').onclick = function () { change('paper'); };
  byId('nav-reset').onclick = function () { prefs = {}; styles.value = 'blawg'; change(mode); };
  styles.onchange = function () { prefs.style = styles.value; change(mode); };
  grain.onchange = function () { prefs.grain = grain.checked; change(mode); };
  motion.onchange = function () { prefs.motion = motion.checked; change(mode); };
  os.addListener(apply);
  apply();

  // Keep the row stationary when a panel opens. Flip below the handle only
  // if the top edge prevents opening upward. On short screens only the panel scrolls.
  function fit() {
    if (!pane) return;
    var r = nav.getBoundingClientRect(), above = r.top - 12, below = window.innerHeight - r.bottom - 12;
    var down = pane.scrollHeight > above && below > above;
    nav.setAttribute('data-side', down ? 'below' : 'above');
    pane.style.maxHeight = Math.max(40, down ? below : above) + 'px';
  }
  var phone=matchMedia('(max-width:760px)'), short=matchMedia('(orientation:landscape) and (max-height:549px)');
  var dockKey='blawg-nav-position', position, scheduled;
  try {
    var point=JSON.parse(localStorage.getItem(dockKey));
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) position=point;
  } catch (_) {}
  function persist() {
    try {
      if (position) localStorage.setItem(dockKey,JSON.stringify(position));
      else localStorage.removeItem(dockKey);
    } catch (_) {}
  }
  function place(x, y) {
    if (phone.matches || short.matches) return;
    nav.classList.remove('dodge');
    nav.classList.add('placed');
    var w = html.clientWidth - nav.offsetWidth, h = window.innerHeight - nav.offsetHeight;
    nav.style.left = Math.round(Math.min(w - 8, Math.max(8, x))) + 'px';
    nav.style.top = Math.round(Math.min(h - 8, Math.max(8, y))) + 'px';
    nav.style.bottom = 'auto';
    fit();
  }
  function pin() {
    var box=nav.getBoundingClientRect();
    position={x:box.left,y:box.top}; persist();
  }
  function reset() { position=null; persist(); refit(); }
  function refit() {
    nav.classList.remove('placed','dodge');
    nav.style.left=nav.style.top=nav.style.bottom='';
    if (position) place(position.x,position.y);
    fit(); schedule();
  }
  function overlaps(box,x,y,w,h) {
    return box.left<x+w && box.right>x && box.top<y+h && box.bottom>y;
  }
  function avoidControls() {
    scheduled=0;
    if (phone.matches) {
      var intro=document.querySelector('.hero .htext') || document.querySelector('.hero');
      nav.classList.toggle('waiting',!standalone && !!intro && intro.getBoundingClientRect().top>=bar.getBoundingClientRect().bottom);
      return;
    }
    nav.classList.remove('waiting');
    if (pane || drag || short.matches || nav.contains(document.activeElement)) return;
    var rect=nav.getBoundingClientRect();
    var focus=document.activeElement;
    var left=position?Math.min(html.clientWidth-rect.width-8,Math.max(8,position.x)):html.clientWidth-rect.width-16;
    var top=rect.top;
    var blocked=focus && focus!==document.body && overlaps(focus.getBoundingClientRect(),left,top,rect.width,rect.height);
    // At the default position, samples along the dock find a live Read button
    // beneath it without measuring or tracking every row of a long list.
    if (!blocked && !position) {
      for (var x=left+14;x<html.clientWidth-8 && !blocked;x+=42) {
        blocked=[top-2,top+rect.height/2,rect.bottom+2].some(function (y) {
          return document.elementsFromPoint(x,y).some(function (el) { return el.classList.contains('read-button'); });
        });
      }
    }
    nav.classList.toggle('to-right',left<html.clientWidth/2-rect.width/2);
    nav.classList.toggle('dodge',!!blocked);
  }
  function schedule() { if (!scheduled) scheduled=requestAnimationFrame(avoidControls); }
  byId('nav-position').onclick=reset;
  document.addEventListener('scroll',schedule,{capture:true,passive:true});
  document.addEventListener('focusin',function (ev) {
    schedule();
    if (!phone.matches || nav.contains(ev.target)) return;
    requestAnimationFrame(function () {
      if (ev.target!==document.activeElement || getComputedStyle(nav).visibility==='hidden') return;
      var focus=ev.target.getBoundingClientRect(), edge=nav.getBoundingClientRect().top-5;
      if (focus.top<innerHeight && focus.bottom>edge && focus.height<edge-bar.offsetHeight)
        window.scrollBy(0,focus.bottom-edge);
    });
  });
  document.addEventListener('click',schedule);
  window.addEventListener('hashchange',schedule);
  window.addEventListener('pageshow',schedule);
  window.addEventListener('resize',refit);
  document.addEventListener('DOMContentLoaded',function () {
    var view=byId('view');
    if (view) new MutationObserver(schedule).observe(view,{childList:true,subtree:true});
    refit();
  });

  function close(restore) {
    if (!pane) return;
    var trigger = pane === terminal ? jump : entries;
    clearTimeout(timer);
    pane.hidden = true;
    pane = null;
    trigger.setAttribute('aria-expanded','false');
    nav.classList.remove('raised');
    if (restore) (trigger.getClientRects().length && getComputedStyle(trigger).visibility!=='hidden' ? trigger : byId('menubtn') || map).focus({preventScroll:true});
    schedule();
  }
  function publishedSections() {
    return standalone ? articleSections : window.BlawgInvestigations && window.BlawgInvestigations.publishedSections;
  }
  function toggle(next) {
    var same = pane === next;
    close(false);
    if (same) return;
    pane = next;
    nav.classList.add('raised');
    if (pane === links) {
      // This script executes in the header, before the reader module loads.
      while (links.children.length > 1) links.removeChild(links.lastChild);
      (publishedSections() || []).forEach(function (section) {
        var link = document.createElement('a');
        link.href = home + '#entries&section=' + encodeURIComponent(section);
        link.textContent = section;
        links.appendChild(link);
      });
      entries.setAttribute('aria-expanded','true');
    } else {
      byId('nav-map').hidden = map.style.display === 'none' || (!standalone && !!byId('plain'));
      jump.setAttribute('aria-expanded','true');
      typeLine();
    }
    pane.hidden = false;
    pane.scrollTop = 0;
    fit();
    if (pane === links) links.firstChild.focus({preventScroll:true});
    else byId('nav-close').focus({preventScroll:true});
  }
  window.BlawgNavigator = {
    appearance:function () { if (pane!==terminal) toggle(terminal); },
    reset:reset
  };
  jump.onclick = function () { toggle(terminal); };
  entries.onclick = function () {
    var list = publishedSections();
    if (list && !list.length) { close(false); links.firstChild.click(); }
    else toggle(links);
  };
  byId('nav-close').onclick = function () { close(true); };
  nav.addEventListener('click', function (ev) {
    var a = ev.target.closest('a');
    if (!a || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    close(false);
    if (!standalone && a.id === 'nav-map') {
      ev.preventDefault();
      if (document.querySelector('.mapwrap')) window.scrollTo(0, 0);
      else map.click();
    }
  });
  function outside(ev) { if (!nav.contains(ev.target)) close(false); }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  window.addEventListener('hashchange',function () { close(false); });
  nav.onkeydown = function (ev) {
    var key = ev.key, target = ev.target;
    if (key === 'Escape') {
      if (pane) close(true);
      else { reset(); grip.focus(); }
    } else if (target === grip && /^Arrow/.test(key)) {
      ev.preventDefault();
      var r = nav.getBoundingClientRect(), step = ev.shiftKey ? 60 : 20;
      place(r.left + (key === 'ArrowRight' ? step : key === 'ArrowLeft' ? -step : 0),
        r.top + (key === 'ArrowDown' ? step : key === 'ArrowUp' ? -step : 0));
      pin();
    } else if ((target === entries || links.contains(target)) && /^(ArrowUp|ArrowDown|Home|End)$/.test(key)) {
      ev.preventDefault();
      if (pane !== links) toggle(links);
      var to = key === 'Home' ? links.firstChild : key === 'End' ? links.lastChild :
        key === 'ArrowUp' ? (target === entries ? null : target.previousElementSibling) || links.lastChild :
        (target === entries ? null : target.nextElementSibling) || links.firstChild;
      to.focus();
    }
  };

  var drag, moved;
  function start(ev) {
    if (!ev.isPrimary || ev.button !== 0 || ev.target.closest('#nav-close')) return;
    var r = nav.getBoundingClientRect();
    moved = false;
    drag = { id:ev.pointerId, x:ev.clientX, y:ev.clientY, left:r.left, top:r.top };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }
  function move(ev) {
    if (!drag || drag.id !== ev.pointerId) return;
    var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!moved && dx * dx + dy * dy < 25) return;
    moved = true;
    place(drag.left + dx, drag.top + dy);
  }
  function stop() { if (drag && moved) pin(); drag = null; }
  grip.onpointerdown = start;
  grip.onpointermove = move;
  grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = stop;
  grip.onclick = function (ev) {
    if (moved && ev.detail) { moved = false; return; }
    var r = nav.getBoundingClientRect();
    if (r.left + r.width / 2 < html.clientWidth / 2) reset();
    else { place(16, r.top); pin(); }
  };
}());
