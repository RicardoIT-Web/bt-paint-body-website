(function () {
  var MAX_FILES = 8, MAX_MB = 10;

  document.getElementById('year').textContent = new Date().getFullYear();

  // Mobile menu
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('nav');
  function setMenu(open) {
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  }
  toggle.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') setMenu(false); });

  // Quote form (home page only)
  if (!document.getElementById('quote-form')) return;

  // Photo picker with thumbnails
  var input = document.getElementById('photos');
  var list = document.getElementById('previews');
  var drop = document.getElementById('drop');
  var msg = document.getElementById('form-msg');
  var files = [];

  function say(text, cls) { msg.textContent = text; msg.className = 'form-msg ' + (cls || ''); }

  function sync() {
    var dt = new DataTransfer();
    files.forEach(function (f) { dt.items.add(f); });
    input.files = dt.files;
    list.innerHTML = '';
    files.forEach(function (f, i) {
      var li = document.createElement('li');
      var img = document.createElement('img');
      img.alt = 'Fotografia ' + (i + 1);
      img.src = URL.createObjectURL(f);
      img.onload = function () { URL.revokeObjectURL(img.src); };
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', 'Remover fotografia ' + (i + 1));
      b.addEventListener('click', function () { files.splice(i, 1); sync(); });
      li.appendChild(img); li.appendChild(b); list.appendChild(li);
    });
  }

  function addFiles(incoming) {
    var problems = [];
    Array.prototype.forEach.call(incoming, function (f) {
      if (!/^image\//.test(f.type)) { problems.push(f.name + ' não é uma imagem.'); return; }
      if (f.size > MAX_MB * 1024 * 1024) { problems.push(f.name + ' excede ' + MAX_MB + ' MB.'); return; }
      if (files.length >= MAX_FILES) { problems.push('Máximo de ' + MAX_FILES + ' fotografias.'); return; }
      files.push(f);
    });
    sync();
    say(problems.length ? problems[0] : '', problems.length ? 'error' : '');
  }

  input.addEventListener('change', function () { addFiles(input.files); });
  // Camera button: a separate input (no name) whose photo joins the same list,
  // so it is sent with the form as one of the "fotos".
  var camera = document.getElementById('camera');
  camera.addEventListener('change', function () {
    addFiles(camera.files);
    camera.value = '';
    if (files.length) list.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  ['dragover', 'dragenter'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function () { drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) { e.preventDefault(); addFiles(e.dataTransfer.files); });

  // Shrink a photo in the browser (longest side 1600 px, JPEG) so up to 8
  // photos fit in one email and upload quickly on mobile data.
  var MAX_SIDE = 1600;
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(file.name)); };
      img.src = url;
    });
  }

  var form = document.getElementById('quote-form');
  var endpoint = form.getAttribute('action');

  // The receiving service sleeps when idle (free plan). Wake it as soon as the
  // visitor gets near the form, so sending is quick.
  var woken = false;
  function wake() { if (!woken) { woken = true; fetch(endpoint, { method: 'GET' }).catch(function () {}); } }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries, obs) {
      if (entries.some(function (en) { return en.isIntersecting; })) { wake(); obs.disconnect(); }
    }, { rootMargin: '400px' }).observe(form);
  }
  form.addEventListener('focusin', wake);

  // Submit via fetch so the page stays put
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    var btn = form.querySelector('button[type=submit]');
    btn.disabled = true; say('A preparar as fotografias…');
    var el = form.elements;
    Promise.all(files.map(shrink))
      .catch(function (err) {
        throw new Error('Não foi possível ler a fotografia ' + err.message + '. Experimente outra.');
      })
      .then(function (fotos) {
        say('A enviar… pode demorar até um minuto.');
        var ctrl = 'AbortController' in window ? new AbortController() : null;
        var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 120000);
        return fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            nome: el.nome.value, telefone: el.telefone.value, email: el.email.value,
            carro: el.carro.value, descricao: el.descricao.value, data_preferida: el.data_preferida.value,
            consentimento: el.consentimento.checked, website: el.website.value, fotos: fotos
          }),
          signal: ctrl ? ctrl.signal : undefined
        }).then(function (r) {
          clearTimeout(timer);
          return r.json().catch(function () { return {}; }).then(function (data) {
            if (!r.ok) throw new Error(data.error || 'Não foi possível enviar. Tente novamente ou ligue-nos.');
          });
        }, function () {
          clearTimeout(timer);
          throw new Error('Não foi possível enviar. Verifique a ligação à internet, tente novamente ou ligue-nos.');
        });
      })
      .then(function () {
        form.reset(); files = []; sync();
        say('Pedido enviado! Entraremos em contacto em breve.', 'ok');
      })
      .catch(function (err) { say(err.message, 'error'); })
      .then(function () { btn.disabled = false; });
  });
})();
