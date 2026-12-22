(function () {
  var MAX_FILES = 10, MAX_SIDE = 2400;
  var $ = function (id) { return document.getElementById(id); };
  var queue = []; // { file, url, caption }

  function say(el, text, cls) { el.textContent = text || ''; el.className = 'msg ' + (cls || ''); }

  function api(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.status === 401 && url !== '/api/login') { show(false); }
        if (!r.ok) throw new Error(data.error || 'Ocorreu um erro. Tente novamente.');
        return data;
      });
    });
  }

  function show(loggedIn) {
    $('login-view').hidden = loggedIn;
    $('app-view').hidden = !loggedIn;
    $('logout').hidden = !loggedIn;
    if (loggedIn) loadPhotos();
  }

  // ---- login ----
  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button');
    btn.disabled = true; say($('login-msg'), 'A entrar…');
    api('POST', '/api/login', { user: f.user.value, password: f.password.value })
      .then(function () { f.reset(); say($('login-msg'), ''); show(true); })
      .catch(function (err) { say($('login-msg'), err.message, 'error'); })
      .then(function () { btn.disabled = false; });
  });
  $('logout').addEventListener('click', function () { api('POST', '/api/logout').then(function () { show(false); }); });

  // ---- choose photos ----
  function addPicked(e) {
    Array.prototype.forEach.call(e.target.files, function (file) {
      if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) return;
      if (queue.length >= MAX_FILES) { say($('upload-msg'), 'Máximo de ' + MAX_FILES + ' fotografias de cada vez.', 'error'); return; }
      queue.push({ file: file, url: URL.createObjectURL(file), caption: '' });
    });
    e.target.value = '';
    renderQueue();
    // Bring the "Publicar" button into view so it's one tap after the photo
    if (queue.length) $('upload').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('files').addEventListener('change', addPicked);
  $('camera').addEventListener('change', addPicked);

  function renderQueue() {
    var ul = $('queue'); ul.innerHTML = '';
    queue.forEach(function (q, i) {
      var li = document.createElement('li');
      var img = document.createElement('img'); img.src = q.url; img.alt = '';
      var input = document.createElement('input');
      input.type = 'text'; input.placeholder = 'Legenda (opcional)'; input.maxLength = 80; input.value = q.caption;
      input.setAttribute('aria-label', 'Legenda da fotografia ' + (i + 1));
      input.addEventListener('input', function () { q.caption = input.value; });
      var rm = document.createElement('button');
      rm.type = 'button'; rm.className = 'rm'; rm.textContent = '×'; rm.setAttribute('aria-label', 'Retirar fotografia ' + (i + 1));
      rm.addEventListener('click', function () { URL.revokeObjectURL(q.url); queue.splice(i, 1); renderQueue(); });
      li.appendChild(img); li.appendChild(input); li.appendChild(rm); ul.appendChild(li);
    });
    $('upload').hidden = !queue.length;
  }

  // Shrink big phone photos before sending (keeps uploads fast on mobile data)
  function toJpeg(file) {
    var load = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: 'from-image' })
      : new Promise(function (ok, fail) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = fail; i.src = URL.createObjectURL(file); });
    return load.then(function (img) {
      var w = img.width, h = img.height, s = Math.min(1, MAX_SIDE / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.85);
    });
  }

  $('upload').addEventListener('click', function () {
    var btn = $('upload'); btn.disabled = true;
    say($('upload-msg'), 'A preparar as fotografias…');
    Promise.all(queue.map(function (q) {
      return toJpeg(q.file).then(function (data) { return { data: data, caption: q.caption.trim() }; });
    }))
      .catch(function () { throw new Error('Não foi possível ler uma das fotografias. Experimente outra.'); })
      .then(function (files) { say($('upload-msg'), 'A enviar…'); return api('POST', '/api/photos', { files: files }); })
      .then(function (r) {
        queue.forEach(function (q) { URL.revokeObjectURL(q.url); });
        queue = []; renderQueue();
        say($('upload-msg'), r.added.length + ' fotografia(s) enviada(s). Aparecem no site em poucos minutos.', 'ok');
        loadPhotos();
      })
      .catch(function (err) { say($('upload-msg'), err.message, 'error'); })
      .then(function () { btn.disabled = false; });
  });

  // ---- photos already in the gallery ----
  function loadPhotos() {
    say($('list-msg'), 'A carregar…');
    api('GET', '/api/photos').then(function (r) {
      var ul = $('photos'); ul.innerHTML = '';
      say($('list-msg'), r.photos.length ? '' : 'Ainda não há fotografias na galeria.');
      r.photos.forEach(function (p) {
        var li = document.createElement('li');
        var pic;
        if (p.thumb) { pic = document.createElement('img'); pic.src = p.thumb; pic.alt = ''; pic.loading = 'lazy'; }
        else { pic = document.createElement('div'); pic.className = 'ph'; pic.textContent = 'A processar… aparece no site dentro de minutos'; }
        var cap = document.createElement('span'); cap.textContent = p.caption || '(sem legenda)';
        var del = document.createElement('button');
        del.type = 'button'; del.className = 'link del'; del.textContent = 'Remover';
        del.addEventListener('click', function () {
          if (!confirm('Remover esta fotografia do site?')) return;
          del.disabled = true;
          api('DELETE', '/api/photos/' + encodeURIComponent(p.name) + '?sha=' + encodeURIComponent(p.sha))
            .then(function () { li.remove(); say($('list-msg'), 'Fotografia removida. O site atualiza em poucos minutos.', 'ok'); })
            .catch(function (err) { del.disabled = false; say($('list-msg'), err.message, 'error'); });
        });
        li.appendChild(pic); li.appendChild(cap); li.appendChild(del); ul.appendChild(li);
      });
    }).catch(function (err) { say($('list-msg'), err.message, 'error'); });
  }
  $('refresh').addEventListener('click', loadPhotos);

  api('GET', '/api/session').then(function (r) { show(r.loggedIn); }).catch(function () { show(false); });
})();
