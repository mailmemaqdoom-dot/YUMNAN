/* YUMNAN website: scroll reveals, scroll-to-top, and the contextual Get Started pill.
   Progressive: without this script every section is visible. Respects reduced motion. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* Scroll reveals (only when JavaScript runs, so content is never hidden without it). */
  var targets = document.querySelectorAll('main section > .container');
  if (!reduce && 'IntersectionObserver' in window && targets.length) {
    root.classList.add('js-reveal');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); io.unobserve(entry.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    targets.forEach(function (el) { el.setAttribute('data-reveal', ''); io.observe(el); });
  }

  /* Floating utilities. */
  var top = document.querySelector('.site-util-top');
  var start = document.querySelector('.site-util-start');
  var hero = document.querySelector('.hero');
  var footer = document.querySelector('.site-footer');
  var ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset;
    if (top) top.hidden = y < 640;
    if (start && hero) {
      var pastHero = y > hero.offsetHeight * 0.6;
      var nearFooter = footer ? (footer.getBoundingClientRect().top < window.innerHeight - 40) : false;
      start.classList.toggle('is-shown', pastHero && !nearFooter);
    }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  if (top) top.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });
  /* Install prompt: shown only when the browser says the app can be installed. */
  var installBtn = document.getElementById('install-pwa'), deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; if (installBtn) installBtn.hidden = false; });
  window.addEventListener('appinstalled', function () { deferred = null; if (installBtn) installBtn.hidden = true; });
  if (installBtn) installBtn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; installBtn.hidden = true; });
  });
  update();
})();
