/*
 * Ponte HyperFrames → filme. Uma composição do HyperFrames (index.html com a raiz `data-composition-id`, clipes com
 * `data-start`/`data-duration` e a timeline GSAP pausada em `window.__timelines`) toca como página do filme: o editor
 * chama frame(t), a ponte põe cada timeline em t, mostra só os clipes daquele instante e posiciona os vídeos.
 * Fica na pasta da composição, como o ÚLTIMO script do index.html:  <script src="hf-ponte.js"></script>
 * O mesmo index.html continua renderizando no HyperFrames (npx hyperframes render): a ponte não muda nada lá.
 */
(function () {
  window.__timelines = window.__timelines || {};
  var raiz = document.querySelector('[data-composition-id]') || document.body;
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : null; };
  var clipes = function () {
    return Array.prototype.filter.call(document.querySelectorAll('[data-start]'), function (el) { return el !== raiz; });
  };
  var duracao = function () {
    var d = num(raiz.getAttribute('data-duration')) || 0;
    Object.keys(window.__timelines).forEach(function (k) {
      var tl = window.__timelines[k];
      if (tl && typeof tl.duration === 'function') d = Math.max(d, tl.duration());
    });
    clipes().forEach(function (el) {
      var s = num(el.getAttribute('data-start')) || 0;
      var dd = num(el.getAttribute('data-duration'));
      if (dd != null) d = Math.max(d, s + dd);
    });
    return d || undefined;
  };
  var midias = function () { return Array.prototype.slice.call(document.querySelectorAll('video, audio')); };
  /* só no editor (o HyperFrames nunca chama frame): a página não toca sozinha e não tem som; o som é clipe do filme */
  var parado = false;
  var parar = function () {
    if (parado) return;
    parado = true;
    midias().forEach(function (m) { m.muted = true; m.autoplay = false; try { m.pause(); } catch (e) { /* ainda sem dados */ } });
  };
  var pronto = Promise.all([
    document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(),
    Promise.all(midias().map(function (m) {
      return m.readyState >= 1 ? null : new Promise(function (ok) { m.addEventListener('loadedmetadata', ok, { once: true }); m.addEventListener('error', ok, { once: true }); });
    })),
  ]);
  var posicionar = function (m, alvo) {
    if (Math.abs(m.currentTime - alvo) < 0.002) return null;
    return new Promise(function (ok) {
      var fim = function () { ok(); };
      m.addEventListener('seeked', fim, { once: true });
      setTimeout(fim, 2000);
      m.currentTime = alvo;
    });
  };
  window.film = {
    duration: duracao(),
    width: num(raiz.getAttribute('data-width')) || undefined,
    height: num(raiz.getAttribute('data-height')) || undefined,
    ready: pronto,
    frame: function (t) {
      parar();
      var espera = [];
      clipes().forEach(function (el) {
        var s = num(el.getAttribute('data-start')) || 0;
        var d = num(el.getAttribute('data-duration'));
        var on = t >= s && (d == null || t < s + d);
        el.style.visibility = on ? '' : 'hidden';
        if (on && (el.tagName === 'VIDEO' || el.tagName === 'AUDIO')) {
          var p = posicionar(el, Math.max(0, t - s + (num(el.getAttribute('data-media-start')) || 0)));
          if (p) espera.push(p);
        }
      });
      Object.keys(window.__timelines).forEach(function (k) {
        var tl = window.__timelines[k];
        if (tl && typeof tl.seek === 'function') tl.seek(t, false);
      });
      return espera.length ? Promise.all(espera) : undefined;
    },
  };
})();
