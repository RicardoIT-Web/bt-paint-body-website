(function () {
  var MAX_FILES = 10, MAX_SIDE = 2400;
  var $ = function (id) { return document.getElementById(id); };
  var queue = []; // { file, url, caption }

  function say(el, text, cls) {
    // Only the latest message stays on the page, so an old error doesn't linger
    if (text) Array.prototype.forEach.call(document.querySelectorAll('.msg'), function (m) {
      if (m !== el) { m.textContent = ''; m.className = 'msg'; }
    });
    el.textContent = text || ''; el.className = 'msg ' + (cls || '');
    if (text && (cls === 'ok' || cls === 'error')) toast(text, cls);
  }

  // Notification that drops in at the top of the screen, wherever the page is
  // scrolled, so results and errors are always seen on a phone.
  var toastTimer = null;
  function toast(text, cls) {
    var t = $('toast');
    t.textContent = text;
    t.className = 'toast ' + cls;
    t.setAttribute('role', cls === 'error' ? 'alert' : 'status');
    t.hidden = false;
    void t.offsetWidth; // restart the slide-in
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, cls === 'error' ? 7000 : 4500);
  }
  function hideToast() {
    var t = $('toast');
    t.classList.remove('show');
    setTimeout(function () { if (!t.classList.contains('show')) t.hidden = true; }, 300);
  }
  $('toast').addEventListener('click', hideToast);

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
    if (loggedIn) { loadReviews(); loadPhotos(); }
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
    var project = $('project').value;
    if (!project) { say($('upload-msg'), 'Escolha primeiro o projeto (ou crie um novo).', 'error'); $('project').focus(); return; }
    var btn = $('upload'); btn.disabled = true;
    say($('upload-msg'), 'A preparar as fotografias…');
    Promise.all(queue.map(function (q) {
      return toJpeg(q.file).then(function (data) { return { data: data, caption: q.caption.trim() }; });
    }))
      .catch(function () { throw new Error('Não foi possível ler uma das fotografias. Experimente outra.'); })
      .then(function (files) { say($('upload-msg'), 'A enviar…'); return api('POST', '/api/photos', { project: project, files: files }); })
      .then(function (r) {
        queue.forEach(function (q) { URL.revokeObjectURL(q.url); });
        queue = []; renderQueue();
        say($('upload-msg'), r.added.length + ' fotografia(s) enviada(s) para "' + project + '". Aparecem no site em poucos minutos.', 'ok');
        loadPhotos();
      })
      .catch(function (err) { say($('upload-msg'), err.message, 'error'); })
      .then(function () { btn.disabled = false; });
  });

  // ---- projects ----
  var PROJECT_KEY = 'bt_admin_project';
  function remembered() { try { return localStorage.getItem(PROJECT_KEY) || ''; } catch (e) { return ''; } }
  function remember(name) { try { localStorage.setItem(PROJECT_KEY, name); } catch (e) { /* private mode */ } }

  function fillProjects(projects, select) {
    var sel = $('project');
    var want = select || sel.value || remembered();
    sel.innerHTML = '';
    var first = document.createElement('option');
    first.value = ''; first.textContent = projects.length ? 'Escolha o projeto…' : 'Crie primeiro um projeto';
    sel.appendChild(first);
    projects.filter(function (p) { return p.folder; }).forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.folder; o.textContent = p.name + ' (' + p.photos.length + ')';
      sel.appendChild(o);
    });
    sel.value = want;
    if (sel.value !== want) sel.value = '';
  }
  $('project').addEventListener('change', function () { remember($('project').value); });

  function toggleNew(open) {
    $('new-project-form').hidden = !open;
    $('new-project').hidden = open;
    if (open) $('new-project-name').focus();
  }
  $('new-project').addEventListener('click', function () { toggleNew(true); });
  $('new-project-cancel').addEventListener('click', function () { toggleNew(false); });
  $('new-project-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('new-project-name').value.trim();
    if (!name) { say($('upload-msg'), 'Escreva um nome para o projeto.', 'error'); return; }
    var btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    api('POST', '/api/projects', { name: name })
      .then(function (r) {
        $('new-project-name').value = ''; toggleNew(false);
        remember(r.name);
        say($('upload-msg'), 'Projeto "' + r.name + '" criado. Já pode adicionar fotografias.', 'ok');
        loadPhotos(r.name);
      })
      .catch(function (err) { say($('upload-msg'), err.message, 'error'); })
      .then(function () { btn.disabled = false; });
  });

  // Rename a project (all its photos move with it)
  function renameForm(proj) {
    var wrap = document.createElement('div'); wrap.className = 'rename';
    var open = document.createElement('button');
    open.type = 'button'; open.className = 'link'; open.textContent = '✎ Mudar nome do projeto';
    var form = document.createElement('form'); form.hidden = true; form.className = 'new-project';
    var label = document.createElement('label'); label.textContent = 'Novo nome';
    var input = document.createElement('input'); input.maxLength = 60; input.value = proj.name; input.autocomplete = 'off';
    label.appendChild(input);
    var actions = document.createElement('div'); actions.className = 'new-project-actions';
    var save = document.createElement('button'); save.type = 'submit'; save.className = 'btn'; save.textContent = 'Guardar nome';
    var cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'link'; cancel.textContent = 'Cancelar';
    var msg = document.createElement('p'); msg.className = 'msg'; msg.setAttribute('role', 'status');
    actions.appendChild(save); actions.appendChild(cancel);
    form.appendChild(label); form.appendChild(actions); form.appendChild(msg);
    open.addEventListener('click', function () { form.hidden = false; open.hidden = true; input.focus(); input.select(); });
    cancel.addEventListener('click', function () { form.hidden = true; open.hidden = false; input.value = proj.name; say(msg, ''); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var to = input.value.trim();
      if (!to) { say(msg, 'Escreva o novo nome do projeto.', 'error'); return; }
      if (to === proj.name) { cancel.click(); return; }
      save.disabled = true; say(msg, 'A mudar o nome…');
      api('POST', '/api/projects/rename', { from: proj.folder, to: to })
        .then(function (r) {
          var wasSelected = $('project').value === proj.folder;
          if (wasSelected || remembered() === proj.folder) remember(r.name);
          return loadPhotos(wasSelected ? r.name : '').then(function () {
            say($('list-msg'), 'Nome mudado para "' + r.name + '". O site atualiza em poucos minutos.', 'ok');
          });
        })
        .catch(function (err) { say(msg, err.message, 'error'); })
        .then(function () { save.disabled = false; });
    });
    wrap.appendChild(open); wrap.appendChild(form);
    return wrap;
  }

  // Delete a project with all its photos, after a clear confirmation
  function deleteProject(proj) {
    var wrap = document.createElement('div'); wrap.className = 'delete-project';
    var open = document.createElement('button');
    open.type = 'button'; open.className = 'link del'; open.textContent = '🗑 Apagar projeto';
    var panel = document.createElement('div'); panel.className = 'confirm-delete'; panel.hidden = true;
    panel.setAttribute('role', 'alertdialog');
    var n = proj.photos.length;
    var title = document.createElement('strong');
    title.textContent = 'Apagar o projeto "' + proj.name + '"?';
    var text = document.createElement('p');
    text.textContent = n
      ? 'As ' + (n === 1 ? '1 fotografia' : n + ' fotografias') + ' deste projeto vão ser retiradas do site.'
      : 'Este projeto ainda não tem fotografias.';
    var actions = document.createElement('div'); actions.className = 'new-project-actions';
    var yes = document.createElement('button'); yes.type = 'button'; yes.className = 'btn btn-danger';
    yes.textContent = n ? 'Sim, apagar projeto e ' + (n === 1 ? '1 fotografia' : n + ' fotografias') : 'Sim, apagar projeto';
    var no = document.createElement('button'); no.type = 'button'; no.className = 'link'; no.textContent = 'Cancelar';
    actions.appendChild(yes); actions.appendChild(no);
    panel.appendChild(title); panel.appendChild(text); panel.appendChild(actions);
    open.addEventListener('click', function () { panel.hidden = false; open.hidden = true; no.focus(); });
    no.addEventListener('click', function () { panel.hidden = true; open.hidden = false; open.focus(); });
    yes.addEventListener('click', function () {
      yes.disabled = no.disabled = true;
      api('POST', '/api/projects/delete', { folder: proj.folder })
        .then(function (r) {
          if (remembered() === proj.folder) remember('');
          return loadPhotos('').then(function () {
            say($('list-msg'), 'Projeto "' + r.name + '" apagado. O site atualiza em poucos minutos.', 'ok');
          });
        })
        .catch(function (err) { yes.disabled = no.disabled = false; say($('list-msg'), err.message, 'error'); });
    });
    wrap.appendChild(open); wrap.appendChild(panel);
    return wrap;
  }

  // ---- photos already in the gallery, by project ----
  function loadPhotos(select) {
    say($('list-msg'), 'A carregar…');
    return api('GET', '/api/photos').then(function (r) {
      var box = $('photos'); box.innerHTML = '';
      fillProjects(r.projects, typeof select === 'string' ? select : '');
      say($('list-msg'), r.projects.length ? '' : 'Ainda não há projetos. Crie o primeiro com "+ Novo projeto".');
      r.projects.forEach(function (proj) {
        var group = document.createElement('details');
        group.className = 'proj';
        var sum = document.createElement('summary');
        var nm = document.createElement('strong'); nm.textContent = proj.name;
        var ct = document.createElement('span'); ct.textContent = proj.photos.length + (proj.photos.length === 1 ? ' fotografia' : ' fotografias');
        sum.appendChild(nm); sum.appendChild(ct); group.appendChild(sum);
        if (proj.folder) group.appendChild(renameForm(proj));
        if (proj.folder) group.appendChild(deleteProject(proj));
        if (!proj.photos.length) {
          var empty = document.createElement('p'); empty.className = 'hint';
          empty.textContent = 'Sem fotografias. Só aparece no site depois de adicionar a primeira.';
          group.appendChild(empty);
        }
        var ul = document.createElement('ul'); ul.className = 'photos';
        proj.photos.forEach(function (p) {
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
            api('DELETE', '/api/photos?path=' + encodeURIComponent(p.path) + '&sha=' + encodeURIComponent(p.sha))
              .then(function () { li.remove(); say($('list-msg'), 'Fotografia removida. O site atualiza em poucos minutos.', 'ok'); })
              .catch(function (err) { del.disabled = false; say($('list-msg'), err.message, 'error'); });
          });
          li.appendChild(pic); li.appendChild(cap); li.appendChild(del); ul.appendChild(li);
        });
        group.appendChild(ul);
        box.appendChild(group);
      });
    }).catch(function (err) { say($('list-msg'), err.message, 'error'); });
  }
  $('refresh').addEventListener('click', function () { loadPhotos(); });

  // ---- customer reviews ----
  function fmtDate(iso) {
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? '' : d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function reviewItem(r, pending) {
    var li = document.createElement('li');
    var head = document.createElement('p'); head.className = 'rv-head';
    var name = document.createElement('strong'); name.textContent = r.nome;
    var meta = document.createElement('span');
    meta.textContent = (r.recomenda ? '✓ Recomenda' : '✗ Não recomenda') + ' · ' + fmtDate(r.data);
    meta.className = r.recomenda ? 'rv-yes' : 'rv-no';
    head.appendChild(name); head.appendChild(meta);
    var body = document.createElement('p'); body.className = 'rv-text'; body.textContent = r.texto;
    var actions = document.createElement('div'); actions.className = 'rv-actions';
    function act(url, okText, btns) {
      btns.forEach(function (b) { b.disabled = true; });
      api('POST', url, { id: r.id })
        .then(function () { say($('reviews-msg'), okText, 'ok'); loadReviews(true); })
        .catch(function (err) { btns.forEach(function (b) { b.disabled = false; }); say($('reviews-msg'), err.message, 'error'); });
    }
    var del = document.createElement('button'); del.type = 'button'; del.className = 'link del';
    del.textContent = pending ? 'Apagar' : 'Retirar do site';
    if (pending) {
      var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'btn rv-approve'; ok.textContent = 'Aprovar e publicar';
      ok.addEventListener('click', function () { act('/api/reviews/approve', 'Avaliação aprovada. Aparece no site em poucos minutos.', [ok, del]); });
      actions.appendChild(ok);
    }
    del.addEventListener('click', function () {
      if (!confirm(pending ? 'Apagar esta avaliação? Não será publicada.' : 'Retirar esta avaliação do site?')) return;
      act('/api/reviews/delete', pending ? 'Avaliação apagada.' : 'Avaliação retirada. O site atualiza em poucos minutos.', [del]);
    });
    actions.appendChild(del);
    li.appendChild(head); li.appendChild(body); li.appendChild(actions);
    return li;
  }
  function loadReviews(keepMsg) {
    if (!keepMsg) say($('reviews-msg'), '');
    return api('GET', '/api/reviews').then(function (r) {
      var p = $('pending'), a = $('approved');
      p.innerHTML = ''; a.innerHTML = '';
      r.pending.forEach(function (x) { p.appendChild(reviewItem(x, true)); });
      r.approved.forEach(function (x) { a.appendChild(reviewItem(x, false)); });
      if (!r.pending.length) { var e = document.createElement('li'); e.className = 'rv-empty'; e.textContent = 'Não há avaliações por aprovar.'; p.appendChild(e); }
      $('pending-count').textContent = r.pending.length; $('pending-count').hidden = !r.pending.length;
      $('approved-count').textContent = '(' + r.approved.length + ')';
    }).catch(function (err) { say($('reviews-msg'), err.message, 'error'); });
  }
  $('reviews-refresh').addEventListener('click', function () { loadReviews(); });

  api('GET', '/api/session').then(function (r) {
    // Links back to the public site follow SITE_URL (e.g. after a custom domain)
    if (/^https?:\/\//.test(r.siteUrl || '')) {
      Array.prototype.forEach.call(document.querySelectorAll('.site-home, .site-link'), function (a) { a.href = r.siteUrl.replace(/\/?$/, '/'); });
    }
    show(r.loggedIn);
  }).catch(function () { show(false); });
})();
