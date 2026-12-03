/* Runs on cloud-callback.html only. Reads the tokens an email link carries in the URL fragment,
   stores the session, removes the tokens from the address bar, then sends the person into the app. */
(function () {
  'use strict';
  var Y = window.YUMNAN;
  var title = document.getElementById('cb-title');
  var text = document.getElementById('cb-text');

  function show(heading, body) {
    title.textContent = heading;
    text.textContent = body;
  }

  function readFragment() {
    var raw = window.location.hash.replace(/^#/, '');
    var params = {};
    raw.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = decodeURIComponent(i < 0 ? pair : pair.slice(0, i));
      params[k] = i < 0 ? '' : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
    });
    return params;
  }

  var params = readFragment();
  // Remove the tokens from the address bar and browser history before anything else runs.
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) { /* not supported: the tokens are still cleared from the fragment below */ }

  if (params.error || !params.access_token) {
    show('This link didn’t work', 'It may have expired or already been used. Request a new one from the sign-in page.');
    return;
  }

  Y.cloud.acceptCallback({
    access_token: params.access_token,
    refresh_token: params.refresh_token,
    expires_in: params.expires_in,
    type: params.type
  }).then(function (type) {
    if (type === 'recovery') {
      window.location.replace('/app/#/cloud/reset');
    } else {
      show('Email confirmed', 'Your account is ready. Taking you to YUMNAN…');
      window.location.replace('/app/#/cloud/home');
    }
  }, function (err) {
    show('This link didn’t work', (err && err.message) || 'Request a new link and try again.');
  });
})();
