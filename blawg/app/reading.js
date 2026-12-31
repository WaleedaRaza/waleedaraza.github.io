/* Optional enhancements. The article, links and page order are in the HTML. */
(function () {
  'use strict';
  var back=document.querySelector('#bar .return'), copy=document.querySelector('.copy-link');
  var id=document.body.getAttribute('data-piece');
  if (id) {
    try {
      var ids=JSON.parse(localStorage.getItem('blawg-read') || '[]');
      if (ids.indexOf(id)<0) localStorage.setItem('blawg-read',JSON.stringify(ids.concat([id])));
    } catch (e) {}
  }
  // The normal Back action restores the directory's own history entry,
  // including the originating preview, filters and inner scroll positions.
  var parent=new URL('../',location.href);
  var returning=!!(history.state||{}).blawgBack;
  try {
    var pending=JSON.parse(sessionStorage.getItem('blawg:read'));
    sessionStorage.removeItem('blawg:read');
    if (pending && pending.url===location.href && Date.now()-pending.time<30000) returning=true;
  } catch (ignore) {}
  if (document.referrer) {
    var from=new URL(document.referrer);
    if (from.origin===parent.origin && (from.pathname===parent.pathname ||
        from.pathname===parent.pathname+'index.html' || from.pathname.indexOf(parent.pathname+'read/')===0)) {
      returning=true;
    }
  }
  if (returning && history.length>1) {
    history.replaceState({blawgBack:true},'');
    back.onclick=function(e){
      if (e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
      e.preventDefault(); history.back();
    };
  }
  document.addEventListener('click',function(e){
    if (e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    var link=e.target.closest('main a[href$=".html"]');
    if (!link || link.target || link.origin!==location.origin) return;
    try { sessionStorage.setItem('blawg:read',JSON.stringify({url:link.href,time:Date.now()})); } catch (ignore) {}
  });
  copy.hidden=false;
  copy.onclick=function() {
    function fallback(){ window.prompt('Link to this page',location.href); }
    if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
    navigator.clipboard.writeText(location.href).then(function(){
      copy.textContent='Copied';
      setTimeout(function(){copy.textContent='Copy link';},1500);
    },fallback);
  };
  var figure=document.querySelector('.cover[data-art]');
  if (figure) {
    fetch('../media/index.json').then(function(res){return res.json();}).then(function(library){
      var art=library[figure.dataset.art];
      if (!art || !/^[a-zA-Z0-9_-]+$/.test(art.dir)) return;
      var path='../media/'+art.dir+'/';
      var clip=document.createElement('video');
      clip.controls=true; clip.muted=true; clip.playsInline=true; clip.preload='none';
      clip.poster=path+'poster.jpg'; clip.src=path+'loop.mp4';
      clip.setAttribute('aria-label',art.title||'Artwork');
      var fallback=figure.firstElementChild;
      clip.onerror=function(){if(fallback) figure.replaceChildren(fallback);};
      figure.replaceChildren(clip);
    }).catch(function(){ /* Keep the image if the animation is unavailable. */ });
  }
  function zoom(img){
    var photos=Array.prototype.filter.call(document.querySelectorAll('article img'),function(x){return !x.closest('a');});
    var index=photos.indexOf(img);
    var box=document.createElement('dialog');
    box.className='image-view'; box.setAttribute('aria-label','Picture');
    var photo=document.createElement('img'), controls=document.createElement('nav');
    function move(delta) {
      index=(index+delta+photos.length)%photos.length;
      photo.src=photos[index].src; photo.alt=photos[index].alt;
    }
    function button(label,action) {
      var b=document.createElement('button'); b.type='button'; b.textContent=label; b.onclick=action;
      controls.appendChild(b);
    }
    if(photos.length>1) button('← Previous',function(){move(-1);});
    button('Close',function(){box.close();});
    if(photos.length>1) button('Next →',function(){move(1);});
    box.onkeydown=function(e) {
      if(e.key==='ArrowLeft') move(-1);
      if(e.key==='ArrowRight') move(1);
    };
    box.onclick=function(e){if(e.target===photo || e.target===box) box.close();};
    box.onclose=function(){box.remove();};
    box.append(photo,controls); document.body.appendChild(box); move(0); box.showModal();
  }
  document.querySelectorAll('article img').forEach(function(img){
    if (img.closest('a')) return;
    img.tabIndex=0; img.setAttribute('role','button'); img.setAttribute('aria-label','Enlarge '+(img.alt||'picture'));
    img.onclick=function(){zoom(img);};
    img.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom(img);}};
  });
}());
