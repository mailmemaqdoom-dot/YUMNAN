/* YUMNAN marketing site: scroll reveals, floating controls, product tour, theme choice, install guidance.
   Progressive: without this script every section is visible and every link still works.
   Sets widths and heights through CSSOM (the CSP forbids style attributes). */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ----- measured bars: widths and heights come from data attributes ----- */
  document.querySelectorAll('[data-h]').forEach(function (el) { el.style.setProperty('--h', el.getAttribute('data-h') + '%'); });
  document.querySelectorAll('[data-w]').forEach(function (el) { el.style.setProperty('--w', el.getAttribute('data-w') + '%'); });
  var bars = document.querySelectorAll('.mini-bars i[data-h], .bar i[data-w]');
  if (!reduce) {
    bars.forEach(function (el) { el.dataset.final = el.style.getPropertyValue(el.dataset.h !== undefined ? '--h' : '--w'); el.style.setProperty(el.dataset.h !== undefined ? 'height' : 'width', '0'); });
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      bars.forEach(function (el) { el.style.setProperty(el.dataset.h !== undefined ? 'height' : 'width', el.dataset.final); });
    }); });
  }

  /* ----- scroll reveals ----- */
  var targets = document.querySelectorAll('[data-reveal]');
  if (!reduce && 'IntersectionObserver' in window && targets.length) {
    root.classList.add('js-reveal');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); io.unobserve(entry.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    targets.forEach(function (el) { io.observe(el); });
  }

  /* ----- floating utilities ----- */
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
      var nearFooter = footer ? footer.getBoundingClientRect().top < window.innerHeight - 40 : false;
      start.classList.toggle('is-shown', pastHero && !nearFooter);
    }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  if (top) top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); });
  update();

  /* ----- product tour: tabs with arrow-key support ----- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('#tour-tabs [role="tab"]'));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t, false); });
    t.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  /* ----- theme: System, Light or Dark, remembered on this device ----- */
  var toggle = document.getElementById('theme-toggle');
  var label = document.getElementById('theme-label');
  var glyph = document.getElementById('theme-glyph');
  var order = ['system', 'light', 'dark'];
  var names = { system: 'System', light: 'Light', dark: 'Dark' };
  var glyphs = { system: '◐', light: '☀', dark: '☾' };
  function current() { return root.getAttribute('data-theme') || 'system'; }
  function paint() {
    var c = current();
    if (label) label.textContent = names[c];
    if (glyph) glyph.textContent = glyphs[c];
    if (toggle) toggle.setAttribute('aria-label', 'Appearance: ' + names[c] + '. Activate to change.');
  }
  function setTheme(choice) {
    var dark = choice === 'dark' || (choice === 'system' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    root.setAttribute('data-theme', choice);
    root.setAttribute('data-resolved', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#161A11' : '#414735');
    try { localStorage.setItem('yumnan.theme', choice); } catch (e) { /* storage unavailable: applies for this visit */ }
    paint();
  }
  if (toggle) {
    toggle.addEventListener('click', function () { setTheme(order[(order.indexOf(current()) + 1) % order.length]); });
    paint();
  }
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onSystem = function () { if (current() === 'system') setTheme('system'); };
    if (mq.addEventListener) mq.addEventListener('change', onSystem); else if (mq.addListener) mq.addListener(onSystem);
  }

  /* ----- install: only when the app is not already installed ----- */
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var installBtn = document.getElementById('install-pwa');
  var hint = document.getElementById('install-hint');
  var deferred = null;
  function ios() { return /iPhone|iPad|iPod/.test(navigator.userAgent || '') && !window.MSStream; }
  if (!standalone && ios() && hint) {
    hint.textContent = 'On iPhone or iPad: tap Share in Safari, then Add to Home Screen.';
    hint.hidden = false;
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    if (standalone) return;
    e.preventDefault();
    deferred = e;
    if (installBtn) installBtn.hidden = false;
    if (hint) hint.hidden = true;
  });
  window.addEventListener('appinstalled', function () {
    deferred = null;
    if (installBtn) installBtn.hidden = true;
    if (hint) hint.hidden = true;
  });
  if (installBtn) installBtn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; installBtn.hidden = true; });
  });
  /* ----- scroll-spy: the nav shows where the reader is ----- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.primary-nav a[href^="#"]'));
  if ('IntersectionObserver' in window && navLinks.length) {
    var byId = {};
    navLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) { a.removeAttribute('aria-current'); });
        var link = byId[en.target.id];
        if (link) link.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) { var el = document.getElementById(id); if (el) spy.observe(el); });
  }
})();
