/* MIRAGE — portal.js */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    return Promise.resolve();
  }

  /* Invite receipt shown after adding faculty when SMTP is off: the temp
     password and verification link must be handed over directly. */
  function inviteCard(d) {
    const box = document.createElement('span');
    box.style.cssText =
      'display:block;border:1px solid rgba(200,255,46,.45);background:rgba(200,255,46,.06);padding:.8rem;margin-top:.5rem;border-radius:8px';
    const line = (html, style) => {
      const s = document.createElement('span');
      s.style.cssText = 'display:block;' + (style || '');
      s.innerHTML = html;
      box.appendChild(s);
      return s;
    };
    line('// NO EMAIL SENT — SMTP NOT CONFIGURED', 'font-size:.68rem;letter-spacing:.14em;color:#c8ff2e');
    line(esc(d.message), 'margin-top:.5rem;font-size:.78rem;line-height:1.6');
    line('TEMPORARY PASSWORD', 'margin-top:.8rem;font-size:.66rem;letter-spacing:.14em;opacity:.7');

    const pwRow = document.createElement('span');
    pwRow.style.cssText = 'display:flex;gap:.6rem;align-items:center;margin-top:.3rem;flex-wrap:wrap';
    const pw = document.createElement('code');
    pw.textContent = d.devPassword;
    pw.style.cssText = 'font-size:1.05rem;letter-spacing:.08em;color:#c8ff2e;font-weight:700';
    const cpw = document.createElement('button');
    cpw.type = 'button';
    cpw.className = 'btn btn--ghost';
    cpw.style.cssText = 'padding:.3rem .7rem;font-size:.7rem';
    cpw.textContent = 'Copy';
    cpw.addEventListener('click', () => {
      copyText(d.devPassword).then(() => {
        cpw.textContent = 'COPIED ✓';
        setTimeout(() => { cpw.textContent = 'Copy'; }, 1500);
      });
    });
    pwRow.appendChild(pw);
    pwRow.appendChild(cpw);
    box.appendChild(pwRow);

    line('VERIFICATION LINK', 'margin-top:.8rem;font-size:.66rem;letter-spacing:.14em;opacity:.7');
    const vRow = document.createElement('span');
    vRow.style.cssText = 'display:flex;gap:.6rem;align-items:center;margin-top:.3rem;flex-wrap:wrap';
    const v = document.createElement('code');
    v.textContent = d.verifyUrl;
    v.style.cssText = 'font-size:.68rem;word-break:break-all;color:#35e7ff';
    const cv = document.createElement('button');
    cv.type = 'button';
    cv.className = 'btn btn--ghost';
    cv.style.cssText = 'padding:.3rem .7rem;font-size:.7rem';
    cv.textContent = 'Copy link';
    cv.addEventListener('click', () => {
      copyText(d.verifyUrl).then(() => {
        cv.textContent = 'COPIED ✓';
        setTimeout(() => { cv.textContent = 'Copy link'; }, 1500);
      });
    });
    vRow.appendChild(v);
    vRow.appendChild(cv);
    box.appendChild(vRow);

    line(
      'Send them both (or use “Verify with temp password” at /verify-email). They sign in at /login, verify, then set their own password.',
      'margin-top:.8rem;font-size:.7rem;line-height:1.6;opacity:.8'
    );
    return box;
  }

  const BLURBS = {
    admin: 'Full clearance. Approve access requests, manage the inventory and keep the booking board honest.',
    student: 'Book headsets, join build nights and sign out test gear. Break things, report back.',
    faculty: 'Review student builds, mentor teams and reserve the volume for crits and demos.',
  };

  let ME = null;

  function logout() {
    const btn = $('#logoutBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'LOGGING OUT…'; }
    mirageApi.fetch('/api/auth/logout', { method: 'POST' })
      .then(() => { mirageApi.setToken(''); location.assign('/login'); })
      .catch(() => { mirageApi.setToken(''); location.assign('/login'); });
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
      $('#gateTitle').textContent = 'Verify your email';
      $('#gateMsg').textContent =
        'Open the verification link the admin shared with you — or choose “Verify with temp password” and enter the temporary password you were given.';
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
      mirageApi.fetch('/api/auth/change-password', {
        method: 'POST',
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
    mirageApi.fetch('/api/admin/faculty')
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
      mirageApi.fetch('/api/admin/faculty', {
        method: 'POST',
        body: JSON.stringify({ name, email }),
      })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Invite failed.');
          ok.textContent = '';
          if (d.devPassword && d.verifyUrl) {
            ok.appendChild(inviteCard(d));
          } else {
            ok.textContent = d.message || 'Invite sent.';
          }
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

  mirageApi.fetch('/api/auth/me')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.authenticated || !d.user) {
        mirageApi.setToken('');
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
      $('#portalFoot').textContent = 'SIGNED IN AS ' + String(u.username).toUpperCase() + ' · XR-128';

      initGate(u);
      if (role === 'admin') initAdminPanel();
    })
    .catch(() => location.replace('/login'));

  $('#logoutBtn').addEventListener('click', logout);
})();
