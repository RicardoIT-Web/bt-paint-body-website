// Reviews: shows reviews approved by Bruno (avaliacoes/aprovadas.json) above
// the Facebook ones, and sends new reviews from the form to the admin app,
// where they wait for approval.
(function () {
  var API = 'https://bt-galeria-admin.onrender.com/api/avaliacao';
  var COLORS = ['#4f8a1c', '#2c6e8f', '#8f5a2c', '#6b3d8f', '#8f2c4b', '#2c8f6e', '#5a6b1c'];
  var MONTHS = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
  var list = document.querySelector('#avaliacoes .reviews');
  if (!list) return;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function colorFor(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return COLORS[h % COLORS.length];
  }
  function review(r) {
    var fig = el('figure', 'review');
    var cap = el('figcaption');
    var av = el('span', 'review-avatar', (r.nome.trim()[0] || '?').toUpperCase());
    av.style.background = colorFor(r.nome);
    av.setAttribute('aria-hidden', 'true');
    var who = el('span', 'review-who');
    who.appendChild(el('strong', null, r.nome));
    var meta = el('span');
    meta.appendChild(el('span', r.recomenda ? 'review-rec' : 'review-rec no', r.recomenda ? '✓ Recomenda' : '✗ Não recomenda'));
    var m = /^(\d{4})-(\d{2})/.exec(r.data || '');
    if (m) {
      meta.appendChild(document.createTextNode(' · '));
      var t = el('time', null, MONTHS[+m[2] - 1] + ' de ' + m[1]);
      t.setAttribute('datetime', m[1] + '-' + m[2]);
      meta.appendChild(t);
    }
    who.appendChild(meta);
    cap.appendChild(av); cap.appendChild(who);
    fig.appendChild(cap);
    fig.appendChild(el('blockquote', null, r.texto));
    return fig;
  }

  fetch('avaliacoes/aprovadas.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : { reviews: [] }; })
    .then(function (d) {
      var first = list.firstElementChild;
      (d.reviews || []).forEach(function (r) {
        if (r && r.nome && r.texto) list.insertBefore(review(r), first);
      });
    })
    .catch(function () { /* keep the Facebook reviews only */ });

  // ---- form ----
  var form = document.getElementById('review-form');
  var open = document.getElementById('review-open');
  var msg = document.getElementById('review-msg');
  var woke = false;
  function say(text, cls) { msg.textContent = text; msg.className = 'form-msg ' + (cls || ''); }

  open.addEventListener('click', function () {
    var show = form.hidden;
    form.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    if (show) {
      form.nome.focus();
      // Wake the free-plan server now, so sending is quick
      if (!woke) { woke = true; fetch(API, { mode: 'cors' }).catch(function () {}); }
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var nome = form.nome.value.trim(), texto = form.texto.value.trim();
    if (!nome || !texto) return say('Escreva o seu nome e a sua avaliação.', 'error');
    if (!form.consentimento.checked) return say('Confirme que aceita a publicação da avaliação.', 'error');
    var btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    say('A enviar…');
    fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: nome,
        texto: texto,
        recomenda: form.querySelector('input[name=recomenda]:checked').value,
        consentimento: true,
        website: form.website.value
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Não foi possível enviar. Tente novamente.');
      });
    }).then(function () {
      form.reset();
      say('Obrigado! A sua avaliação foi enviada e aparece no site depois de o Bruno a ver.', 'ok');
    }).catch(function (err) {
      say(err.message && err.message !== 'Failed to fetch' ? err.message : 'Não foi possível enviar. Verifique a ligação e tente novamente.', 'error');
    }).then(function () { btn.disabled = false; });
  });
})();
