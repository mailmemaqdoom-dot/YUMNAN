/* YUMNAN cloud client: real accounts with Supabase Auth and the household API, with no bundler.
   Only the public publishable key lives here. The service-role key must never appear in this file or the repository.
   Session tokens are kept in localStorage under their own key, separate from the demonstration data (yumnan.*),
   so resetting the demonstration never signs the user out and never touches a real household. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});

  var CONFIG = {
    url: 'https://dxoxpfwcxevzeofvtalq.supabase.co',
    key: 'sb_publishable_uSJlFf6vD7qAvSlqjF-zAg_yn-6P5M2'
  };
  var SESSION_KEY = 'yumnan-cloud-session';
  var session = null;
  var loaded = false;

  function now() { return Math.floor(Date.now() / 1000); }

  function store() {
    try { return window.localStorage; } catch (e) { return null; }
  }
  function loadSession() {
    if (loaded) return session;
    loaded = true;
    var s = store();
    try { session = s && s.getItem(SESSION_KEY) ? JSON.parse(s.getItem(SESSION_KEY)) : null; } catch (e) { session = null; }
    if (session && (!session.access_token || !session.refresh_token)) session = null;
    return session;
  }
  function saveSession(next) {
    session = next || null;
    loaded = true;
    var s = store();
    try {
      if (session) s.setItem(SESSION_KEY, JSON.stringify(session));
      else if (s) s.removeItem(SESSION_KEY);
    } catch (e) { /* storage unavailable: the session lasts for this page only */ }
  }
  function sessionFrom(body) {
    return {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: now() + (Number(body.expires_in) || 3600),
      user: body.user || null
    };
  }

  /* Error messages are written for people. Raw server text is never shown. */
  function friendly(code) {
    switch (code) {
      case 'invalid_credentials': return 'That email and password don’t match.';
      case 'email_not_confirmed': return 'Confirm your email first. Check your inbox for the link we sent.';
      case 'user_already_exists': case 'email_exists': return 'An account already exists for that email. Sign in instead.';
      case 'weak_password': return 'Choose a stronger password of at least 12 characters.';
      case 'over_email_send_rate_limit': return 'Too many emails were requested. Wait a few minutes and try again.';
      case 'over_request_rate_limit': return 'Too many attempts. Wait a few minutes and try again.';
      case 'session_not_found': case 'refresh_token_not_found': return 'Your session has ended. Sign in again.';
      case 'network': return 'Could not reach YUMNAN’s servers. Check your connection and try again.';
      case 'no_session': return 'Sign in to continue.';
      default: return 'Something went wrong. Try again in a moment.';
    }
  }
  function failure(status, data) {
    // Database rules raise plain-language messages with code P0001; they are written for people and safe to show.
    if (data && data.code === 'P0001' && typeof data.message === 'string' && data.message) {
      return { code: 'P0001', status: status, message: data.message };
    }
    if (data && data.code === '42501') return { code: '42501', status: status, message: 'You do not have permission to do that.' };
    var code = (data && (data.error_code || data.code)) || '';
    if (!code && data && typeof data.msg === 'string' && /rate/i.test(data.msg)) code = 'over_request_rate_limit';
    if (!code) code = status === 401 || status === 403 ? 'session_not_found' : 'http_' + status;
    return { code: code, status: status, message: friendly(code) };
  }

  function request(method, path, body, options) {
    options = options || {};
    var headers = { apikey: CONFIG.key, 'Content-Type': 'application/json', Accept: 'application/json' };
    if (!options.anonymous && session && session.access_token) headers.Authorization = 'Bearer ' + session.access_token;
    return fetch(CONFIG.url + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) throw failure(res.status, data);
        return data;
      });
    }, function () { throw { code: 'network', message: friendly('network') }; });
  }

  /* The address Supabase sends people back to after they open an email link. */
  function callbackUrl() {
    return window.location.origin + '/app/cloud-callback';
  }

  function signUp(email, password, displayName) {
    return request('POST', '/auth/v1/signup?redirect_to=' + encodeURIComponent(callbackUrl()), {
      email: email, password: password, data: { display_name: displayName }
    }, { anonymous: true }).then(function (body) {
      if (body && body.access_token) { saveSession(sessionFrom(body)); return { needsConfirmation: false }; }
      return { needsConfirmation: true };
    });
  }

  function signIn(email, password) {
    return request('POST', '/auth/v1/token?grant_type=password', { email: email, password: password }, { anonymous: true })
      .then(function (body) { saveSession(sessionFrom(body)); return session; });
  }

  function resendConfirmation(email) {
    return request('POST', '/auth/v1/resend?redirect_to=' + encodeURIComponent(callbackUrl()), { type: 'signup', email: email }, { anonymous: true });
  }

  /* Always resolves the same way, whether or not an account exists, so the form cannot be used to discover accounts. */
  function requestPasswordReset(email) {
    return request('POST', '/auth/v1/recover?redirect_to=' + encodeURIComponent(callbackUrl()), { email: email }, { anonymous: true })
      .catch(function (err) { if (err && err.code === 'network') throw err; return null; });
  }

  function updatePassword(password) {
    return ensureFresh().then(function () {
      return request('PUT', '/auth/v1/user', { password: password });
    });
  }

  function signOut() {
    var had = loadSession();
    var done = had ? request('POST', '/auth/v1/logout', {}).catch(function () { return null; }) : Promise.resolve(null);
    return done.then(function () { saveSession(null); });
  }

  /* Refresh the access token shortly before it expires. A rejected refresh ends the session. */
  function ensureFresh() {
    var s = loadSession();
    if (!s) return Promise.reject({ code: 'no_session', message: friendly('no_session') });
    if (s.expires_at - 60 > now()) return Promise.resolve(s);
    return request('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token }, { anonymous: true })
      .then(function (body) { saveSession(sessionFrom(body)); return session; }, function (err) { saveSession(null); throw err; });
  }

  /* Called by the callback page with the tokens from the email link. Fetches the user, then stores the session. */
  function acceptCallback(tokens) {
    if (!tokens || !tokens.access_token || !tokens.refresh_token) return Promise.reject({ code: 'link_invalid', message: 'This link is invalid or has expired. Request a new one.' });
    saveSession({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, expires_at: now() + (Number(tokens.expires_in) || 3600), user: null });
    return request('GET', '/auth/v1/user').then(function (user) {
      session.user = user;
      saveSession(session);
      return tokens.type || 'signup';
    }, function (err) { saveSession(null); throw err; });
  }

  function rpc(name, args) {
    return ensureFresh().then(function () {
      return request('POST', '/rest/v1/rpc/' + name, args || {});
    });
  }

  function select(path) {
    return ensureFresh().then(function () { return request('GET', '/rest/v1/' + path); });
  }

  Y.cloud = {
    config: { url: CONFIG.url },
    callbackUrl: callbackUrl,
    isSignedIn: function () { return !!loadSession(); },
    user: function () { var s = loadSession(); return s && s.user ? s.user : null; },
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    resendConfirmation: resendConfirmation,
    requestPasswordReset: requestPasswordReset,
    updatePassword: updatePassword,
    acceptCallback: acceptCallback,
    ensureFresh: ensureFresh,
    rpc: rpc,
    select: select,
    friendly: friendly,
    _resetForTests: function () { session = null; loaded = false; }
  };
})();
