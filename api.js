/* MIRAGE — shared API helper for the static site.
   window.MIRAGE.apiBase (from /config.js) points at the API origin:
   - "" (empty)            → same origin (local dev / API-hosted pages)
   - "https://…onrender.com" → cross origin (Firebase Hosting)
   The session is sent as `Authorization: Bearer <token>` because third-party
   cookies are blocked in some browsers; the cookie is still set as a fallback. */
(function () {
  'use strict';

  var BASE = (window.MIRAGE && window.MIRAGE.apiBase) || '';
  var KEY = 'mirage_token';

  function token() {
    try {
      return localStorage.getItem(KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function setToken(t) {
    try {
      if (t) localStorage.setItem(KEY, t);
      else localStorage.removeItem(KEY);
    } catch (e) {
      /* storage unavailable — cookie fallback still works same-origin */
    }
  }

  function apiFetch(path, opts) {
    opts = opts || {};
    var headers = {};
    var k;
    if (opts.headers) for (k in opts.headers) headers[k] = opts.headers[k];
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    // JSON bodies arrive as strings; FormData must keep its own boundary.
    if (typeof opts.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    opts.headers = headers;
    if (!opts.credentials) opts.credentials = 'include';
    return fetch(BASE + path, opts);
  }

  window.mirageApi = { base: BASE, fetch: apiFetch, token: token, setToken: setToken };
})();
