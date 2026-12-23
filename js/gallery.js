// Gallery of past works, organised by project. Data comes from
// galeria/galeria.json, which is generated from the photos the owner uploads
// to galeria/fotos/<project>/.
(function () {
  var PAGE = 48;
  var section = document.getElementById('trabalhos');
  var grid = document.getElementById('gallery');
  var more = document.getElementById('gallery-more');
  var box = document.getElementById('lightbox');
  var boxImg = box.querySelector('img');
  var boxCap = box.querySelector('figcaption');
  var photos = [], shown = 0, current = 0, lastFocus = null;

  // Projects: the page lists them, and #<project-slug> opens one.
  var projects = [];
  var list = document.getElementById('projects');
  var lead = document.getElementById('projects-lead');
  var view = document.getElementById('project-view');
  var title = document.getElementById('project-title');
  var count = document.getElementById('project-count');
  var baseTitle = document.title;

  fetch('galeria/galeria.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (data) {
      projects = (data && data.projects) || [];
      section.hidden = false;
      if (!projects.length) { showEmpty(); return; }
      renderProjects();
      route();
      window.addEventListener('hashchange', route);
    })
    .catch(showEmpty);

  function showEmpty() {
    section.hidden = false;
    var empty = document.getElementById('gallery-empty');
    if (empty) empty.hidden = false;
  }

  function plural(n) { return n + (n === 1 ? ' fotografia' : ' fotografias'); }

  function renderProjects() {
    projects.forEach(function (p) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + p.slug;
      var img = document.createElement('img');
      img.src = p.cover; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.width = 600; img.height = 450;
      var name = document.createElement('strong'); name.textContent = p.name;
      var n = document.createElement('span'); n.textContent = plural(p.photos.length);
      a.appendChild(img); a.appendChild(name); a.appendChild(n);
      li.appendChild(a); list.appendChild(li);
    });
  }

  function route() {
    var slug = decodeURIComponent(location.hash.slice(1));
    var project = null;
    projects.forEach(function (p) { if (p.slug === slug) project = p; });
    if (!box.hidden) close();
    list.hidden = lead.hidden = !!project;
    view.hidden = !project;
    if (!project) { document.title = baseTitle; return; }
    title.textContent = project.name;
    count.textContent = plural(project.photos.length);
    document.title = project.name + ' | ' + baseTitle;
    photos = project.photos; shown = 0; grid.innerHTML = '';
    showMore();
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }

  function label(p, i) { return p.caption || 'Trabalho realizado ' + (i + 1); }

  function showMore() {
    var end = Math.min(shown + PAGE, photos.length);
    for (var i = shown; i < end; i++) {
      var p = photos[i];
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.index = i;
      b.setAttribute('aria-label', 'Ver fotografia: ' + label(p, i));
      var img = document.createElement('img');
      img.src = p.thumb; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.width = 600; img.height = 450;
      b.appendChild(img);
      if (p.caption) {
        var c = document.createElement('span');
        c.className = 'cap'; c.textContent = p.caption;
        b.appendChild(c);
      }
      li.appendChild(b); grid.appendChild(li);
    }
    shown = end;
    more.hidden = shown >= photos.length;
  }

  more.addEventListener('click', showMore);
  grid.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-index]');
    if (b) open(Number(b.dataset.index));
  });

  function render() {
    var p = photos[current];
    boxImg.src = p.src;
    boxImg.alt = label(p, current);
    if (p.w && p.h) { boxImg.width = p.w; boxImg.height = p.h; }
    boxCap.textContent = (p.caption ? p.caption + ' · ' : '') + (current + 1) + ' / ' + photos.length;
    var single = photos.length < 2;
    box.querySelector('.lb-prev').hidden = single;
    box.querySelector('.lb-next').hidden = single;
    // Preload neighbours for quick swiping
    [current + 1, current - 1].forEach(function (i) {
      var n = photos[(i + photos.length) % photos.length];
      if (n) new Image().src = n.src;
    });
  }

  function open(i) {
    lastFocus = document.activeElement;
    current = i; render();
    box.hidden = false;
    document.body.classList.add('lb-open');
    box.querySelector('.lb-close').focus();
  }
  function close() {
    box.hidden = true;
    document.body.classList.remove('lb-open');
    boxImg.removeAttribute('src');
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  function step(d) { current = (current + d + photos.length) % photos.length; render(); }

  box.querySelector('.lb-close').addEventListener('click', close);
  box.querySelector('.lb-prev').addEventListener('click', function () { step(-1); });
  box.querySelector('.lb-next').addEventListener('click', function () { step(1); });
  box.addEventListener('click', function (e) { if (e.target === box || e.target.tagName === 'FIGURE') close(); });
  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'Tab') { // keep focus inside the dialog
      var f = Array.prototype.filter.call(box.querySelectorAll('button'), function (x) { return !x.hidden; });
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // Swipe on phones
  var x0 = null;
  box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
