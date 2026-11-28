/* Runs synchronously in <head>, before first paint, so the saved theme is applied without a flash.
   Stores nothing new: it only reads the choice. Any failure falls back to the device setting. */
(function () {
  var root = document.documentElement, choice = 'system';
  try {
    var saved = localStorage.getItem('yumnan.theme');
    if (saved === 'light' || saved === 'dark') choice = saved;
  } catch (e) { /* storage unavailable: follow the device */ }
  var dark = choice === 'dark' || (choice === 'system' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
  root.setAttribute('data-theme', choice);
  root.setAttribute('data-resolved', dark ? 'dark' : 'light');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#161A11' : '#414735');
})();
