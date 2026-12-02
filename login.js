/* MIRAGE — login.js */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const form = $('#loginForm');
  const err = $('#loginErr');
  const btn = $('#loginBtn');
  const userField = $('#l-user');
  const passField = $('#l-pass');
  let role = 'admin';

  function fail(msg) {
    err.textContent = msg;
    err.classList.add('is-on');
  }

  $$('.roles button').forEach((b) =>
    b.addEventListener('click', () => {
      role = b.dataset.role;
      document.documentElement.dataset.role = role;
      document.body.dataset.role = role;
      $$('.roles button').forEach((x) => {
        const on = x === b;
        x.classList.toggle('is-on', on);
        x.setAttribute('aria-selected', String(on));
      });
      userField.focus();
      err.classList.remove('is-on');
    })
  );

  // Already signed in? Skip the form.
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.authenticated) location.replace('/portal');
    })
    .catch(() => {});

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.classList.remove('is-on');
    const username = userField.value.trim();
    const password = passField.value;
    let bad = false;
    userField.classList.toggle('is-err', !username);
    passField.classList.toggle('is-err', !password);
    if (!username) {
      userField.focus();
      bad = true;
    } else if (!password) {
      passField.focus();
      bad = true;
    }
    if (bad) return;
    btn.disabled = true;
    btn.textContent = 'CHECKING…';
    fetch('/api/auth/user-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ username, password, role }),
    })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Login failed.');
        location.assign('/portal');
      })
      .catch((ex) => {
        fail(ex.message || 'Login failed.');
        btn.disabled = false;
        btn.innerHTML = 'Log in<i aria-hidden="true">→</i>';
        passField.value = '';
        passField.focus();
      });
  });

  form.addEventListener('input', (e) => {
    if (e.target.classList) e.target.classList.remove('is-err');
    err.classList.remove('is-on');
  });

  /* ── Google sign-in (Google Identity Services) ── */
  const gWrap = $('#gWrap');
  const gErr = $('#gErr');
  const orDivider = $('#orDivider');
  let gTries = 0;

  function googleFail(msg) {
    gErr.textContent = msg;
    gErr.classList.add('is-on');
  }

  function onGoogleCredential(resp) {
    const idToken = (resp && resp.credential) || (typeof resp === 'string' ? resp : '');
    gErr.classList.remove('is-on');
    if (!idToken) {
      googleFail('Google sign-in returned no credential. Please try again.');
      return;
    }
    fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ idToken }),
    })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Google sign-in failed.');
        location.assign('/portal');
      })
      .catch((ex) => googleFail(ex.message || 'Google sign-in failed.'));
  }

  function initGoogle() {
    const clientId = window.MIRAGE && window.MIRAGE.googleClientId;
    if (!clientId) {
      gWrap.hidden = true;
      orDivider.hidden = true;
      return;
    }
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      if (++gTries > 100) {
        gWrap.hidden = true;
        orDivider.hidden = true;
        return;
      }
      setTimeout(initGoogle, 100);
      return;
    }
    window.google.accounts.id.initialize({ client_id: clientId, callback: onGoogleCredential });
    window.google.accounts.id.renderButton(document.getElementById('gBtn'), {
      theme: 'filled_black',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: 320,
    });
  }
  initGoogle();
})();
