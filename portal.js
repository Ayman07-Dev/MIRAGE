/* MIRAGE — portal.js */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const BLURBS = {
    admin: 'Full clearance. Approve access requests, manage the inventory and keep the booking board honest.',
    student: 'Book headsets, join build nights and sign out test gear. Break things, report back.',
    faculty: 'Review student builds, mentor teams and reserve the volume for crits and demos.',
  };

  let ME = null;

  function logout() {
    const btn = $('#logoutBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'LOGGING OUT…'; }
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
      .then(() => location.assign('/login'))
      .catch(() => location.assign('/login'));
  }

  function showGate(user) {
    const gate = $('#pwGate');
    const form = $('#gateForm');
    const verifyRow = $('#gateVerifyRow');
    gate.hidden = false;
    if (user.emailVerified) {
      $('#gateKick').textContent = 'TEMPORARY PASSWORD ACTIVE';
      $('#gateTitle').textContent = 'Set your password';
      $('#gateMsg').textContent =
        'Your email is verified. Choose your own permanent password to finish setting up your account.';
      form.hidden = false;
      verifyRow.hidden = true;
      $('#gateCurrent').focus();
    } else {
      $('#gateKick').textContent = 'EMAIL VERIFICATION REQUIRED';
      $('#gateTitle').textContent = 'Check your inbox first';
      $('#gateMsg').textContent =
        'We sent you a verification link and a temporary password. Open the link in that email, come back here, and you can then set your own password.';
      form.hidden = true;
      verifyRow.hidden = false;
    }
  }

  function initGate(user) {
    $('#gateForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#gateErr');
      err.classList.remove('is-on');
      const current = $('#gateCurrent').value;
      const next = $('#gateNew').value;
      const next2 = $('#gateNew2').value;
      if (next.length < 8) { err.textContent = 'New password must be at least 8 characters.'; err.classList.add('is-on'); return; }
      if (next !== next2) { err.textContent = 'Passwords do not match.'; err.classList.add('is-on'); return; }
      const btn = $('#gateSave');
      btn.disabled = true;
      btn.textContent = 'SAVING…';
      fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Could not update password.');
          location.reload();
        })
        .catch((ex) => {
          err.textContent = ex.message;
          err.classList.add('is-on');
          btn.disabled = false;
          btn.textContent = 'Save password';
        });
    });
    $('#gateLogout').addEventListener('click', logout);
    $('#gateLogout2').addEventListener('click', logout);
    if (user.mustChangePassword) showGate(user);
  }

  function facultyStatus(f) {
    if (!f.email_verified) return { label: 'AWAITING VERIFY', cls: 'pill--wait' };
    if (f.must_change_password) return { label: 'SET PASSWORD', cls: 'pill--info' };
    return { label: 'ACTIVE', cls: 'pill--ok' };
  }

  function loadFaculty() {
    fetch('/api/admin/faculty', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const rows = d.items || [];
        $('#facCount').textContent = 'FACULTY — ' + rows.length;
        const tbody = $('#facRows');
        if (!rows.length) {
          tbody.innerHTML = '<tr><td colspan="4" class="ftab__empty">No faculty invited yet.</td></tr>';
          return;
        }
        tbody.innerHTML = rows
          .map((f) => {
            const st = facultyStatus(f);
            const joined = f.created_at ? String(f.created_at).slice(0, 10) : '—';
            return (
              '<tr><td>' + esc(f.name) + '</td><td>' + esc(f.email) + '</td>' +
              '<td><span class="pill ' + st.cls + '">' + st.label + '</span></td>' +
              '<td>' + esc(joined) + '</td></tr>'
            );
          })
          .join('');
      })
      .catch(() => {});
  }

  function initAdminPanel() {
    $('#adminCard').hidden = false;
    loadFaculty();

    $('#facForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#facErr');
      const ok = $('#facOk');
      err.classList.remove('is-on');
      ok.hidden = true;
      const name = $('#facName').value.trim();
      const email = $('#facEmail').value.trim();
      if (!name) { err.textContent = 'Enter the faculty member’s name.'; err.classList.add('is-on'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'Enter a valid email address.'; err.classList.add('is-on'); return; }
      const btn = $('#facSend');
      btn.disabled = true;
      btn.textContent = 'SENDING…';
      fetch('/api/admin/faculty', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email }),
      })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Invite failed.');
          let text = d.message || 'Invite sent.';
          if (d.devPassword) text += ' TEMP PASSWORD (dev): ' + d.devPassword;
          ok.textContent = text;
          ok.hidden = false;
          $('#facForm').reset();
          loadFaculty();
        })
        .catch((ex) => {
          err.textContent = ex.message;
          err.classList.add('is-on');
        })
        .finally(() => {
          btn.disabled = false;
          btn.textContent = 'Send invite';
        });
    });
  }

  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.authenticated || !d.user) {
        location.replace('/login');
        return;
      }
      const u = d.user;
      ME = u;
      const role = u.role || 'student';
      document.documentElement.dataset.role = role;
      document.body.dataset.role = role;
      const name = u.name || u.username;
      $('#whoName').textContent = name;
      $('#whoUser').textContent = u.username;
      $('#whoEmail').textContent = u.email || '—';
      $('#whoRole').textContent = role;
      $('#whoRoleRow').textContent = role;
      $('#avatar').textContent = String(name).trim().charAt(0).toUpperCase() || '?';
      $('#roleBlurb').textContent = BLURBS[role] || BLURBS.student;
      $('#portalFoot').textContent = 'SIGNED IN AS ' + String(u.username).toUpperCase() + ' · B-214';

      initGate(u);
      if (role === 'admin') initAdminPanel();
    })
    .catch(() => location.replace('/login'));

  $('#logoutBtn').addEventListener('click', logout);
})();
