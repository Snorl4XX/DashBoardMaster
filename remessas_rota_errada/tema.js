/* J&T · Rota errada (V2.3): tema antes de desenhar a página (sem piscar) — o escolhido no botão, senão o do sistema. */
(function () {
  var t = null;
  try { t = localStorage.getItem('rre_tema'); } catch (e) { t = null; }
  if (t !== 'dark' && t !== 'light') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
