/* The reader's shortcuts live in the sticky bar until someone moves them.
   Only the palette persists. Every page opens with its text unobstructed. */
(function () {
  'use strict';
  var bar = document.getElementById('bar'), map = document.getElementById('mapbtn');
  if (!bar || !map) return;
  var slot = document.createElement('div');
  slot.className = 'nav-slot';
  slot.innerHTML =
    '<button type="button" id="nav-dock" hidden title="Return navigator to header" aria-label="Return navigator to header">&#8617; Dock</button>' +
    '<nav id="reader-nav" aria-label="Quick navigation">' +
      '<button type="button" id="nav-jump" aria-expanded="false" aria-controls="nav-links" aria-keyshortcuts="Shift+ArrowDown Shift+ArrowUp Shift+ArrowLeft Shift+ArrowRight Escape" title="Jump to a section. Drag to move, or use Shift + arrow keys. Escape returns it to the header.">' +
        '<span class="nav-grip" aria-hidden="true"></span>Jump<span class="nav-chevron" aria-hidden="true"></span>' +
      '</button>' +
      '<div id="nav-links" hidden>' +
        '<a href="#">Top &middot; Hi</a><a href="#collections">Core Collections</a>' +
        '<a href="#entries">Entries</a><a href="#map">Map</a>' +
      '</div>' +
      '<button type="button" id="nav-theme" role="switch" aria-label="Paper theme">' +
        '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor"/></svg>' +
      '</button>' +
    '</nav>';
  bar.insertBefore(slot, map);
  var nav = document.getElementById('reader-nav'), jump = document.getElementById('nav-jump'),
    links = document.getElementById('nav-links'), dock = document.getElementById('nav-dock'),
    theme = document.getElementById('nav-theme'), html = document.documentElement;

  function palette(paper) {
    html.setAttribute('data-reader-theme', paper ? 'paper' : 'dark');
    theme.setAttribute('aria-checked', String(paper));
    theme.title = paper ? 'Switch to dark theme' : 'Switch to paper theme';
  }
  var preference;
  try { preference = localStorage.getItem('blawg-theme'); } catch (e) {}
  palette(preference === 'paper');
  theme.onclick = function () {
    close();
    palette(theme.getAttribute('aria-checked') !== 'true');
    try { localStorage.setItem('blawg-theme', html.getAttribute('data-reader-theme')); } catch (e) {}
  };

  function close() {
    links.hidden = true;
    jump.setAttribute('aria-expanded', 'false');
  }
  function open() {
    var rect = nav.getBoundingClientRect(), below = window.innerHeight - rect.bottom - 16, above = rect.top - 16;
    var entries = document.getElementById('entries-toggle'), core = document.getElementById('browse-1');
    var here = document.querySelector('.mapwrap') ? '#map' : !core ? null : window.pageYOffset < 40 ? '#' :
      entries && !entries.closest('section').hidden && (core.hidden || entries.getBoundingClientRect().top < window.innerHeight / 3) ? '#entries' : '#collections';
    links.lastChild.hidden = map.style.display === 'none' || !!document.getElementById('plain');
    for (var i = 0; i < links.children.length; i++) {
      var a = links.children[i];
      if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
    jump.setAttribute('aria-expanded', 'true');
    links.hidden = false;
    var up = below < links.scrollHeight && above > below;
    links.style.maxHeight = Math.max(up ? above : below, 40) + 'px';
    links.style.top = up ? 'auto' : 'calc(100% + 6px)';
    links.style.bottom = up ? 'calc(100% + 6px)' : 'auto';
    links.style.left = Math.max(8 - rect.left, rect.width - links.offsetWidth) - 1 + 'px';
  }
  nav.addEventListener('focusout', function (ev) {
    if (ev.relatedTarget && !nav.contains(ev.relatedTarget)) close();
  });
  document.addEventListener('pointerdown', function (ev) {
    if (!nav.contains(ev.target)) close();
  });
  /* Home handles local jumps so the index, open articles and search stay in place. */
  links.onclick = function (ev) {
    var a = ev.target, hash = a.getAttribute('href');
    if (!hash || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    close();
    if (hash === '#map') {
      ev.preventDefault();
      if (document.querySelector('.mapwrap')) window.scrollTo(0, 0);
      else map.click(); // retain the current piece on the map
      return;
    }
  };

  function reset() {
    close();
    dock.hidden = true;
    nav.style.transform = '';
  }
  function place(x, y) {
    var r = slot.getBoundingClientRect();
    x = Math.max(8, Math.min(x, html.clientWidth - r.width - 8));
    y = Math.max(bar.getBoundingClientRect().bottom + 6, Math.min(y, window.innerHeight - r.height - 12));
    dock.hidden = false;
    nav.style.transform = 'translate(' + Math.round(x - r.left) + 'px,' + Math.round(y - r.top) + 'px)';
  }
  dock.onclick = function () { reset(); jump.focus(); };
  window.addEventListener('resize', reset);
  var drag = null, moved = false;
  jump.onpointerdown = function (ev) {
    if (!ev.isPrimary || ev.button !== 0) return;
    var r = nav.getBoundingClientRect();
    drag = { id:ev.pointerId, x:ev.clientX, y:ev.clientY, left:r.left, top:r.top };
    moved = false;
    if (jump.setPointerCapture) jump.setPointerCapture(ev.pointerId);
  };
  jump.onpointermove = function (ev) {
    if (!drag || drag.id !== ev.pointerId) return;
    var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!moved && dx * dx + dy * dy < 36) return;
    moved = true;
    close();
    place(drag.left + dx, drag.top + dy);
  };
  jump.onpointerup = function (ev) {
    if (drag && moved && ev.clientY <= bar.getBoundingClientRect().bottom) reset();
    drag = null;
  };
  jump.onlostpointercapture = jump.onpointercancel = function () { drag = null; };
  jump.onclick = function (ev) {
    if (moved && ev.detail) { moved = false; return; }
    if (links.hidden) open(); else close();
  };
  nav.onkeydown = function (ev) {
    var key = ev.key;
    if (key === 'Escape') {
      if (links.hidden) reset(); else close();
      jump.focus();
    } else if (ev.shiftKey && ev.target === jump && /^Arrow/.test(key)) {
      ev.preventDefault();
      close();
      var r = nav.getBoundingClientRect();
      place(r.left + (key === 'ArrowRight' ? 32 : key === 'ArrowLeft' ? -32 : 0),
        r.top + (key === 'ArrowDown' ? 32 : key === 'ArrowUp' ? -32 : 0));
    } else if ((ev.target === jump || links.contains(ev.target)) && (key === 'ArrowDown' || key === 'ArrowUp')) {
      ev.preventDefault();
      if (links.hidden) open();
      var down = key === 'ArrowDown';
      var to = ev.target === jump ? null : down ? ev.target.nextElementSibling : ev.target.previousElementSibling;
      if (!to || to.hidden) to = down ? links.firstChild : links.lastChild;
      if (to.hidden) to = to.previousElementSibling;
      to.focus();
    }
  };
}());
