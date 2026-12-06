/* MIRAGE — portal.js (member dashboard: events · people · profile) */
(() => {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    return Promise.resolve();
  }

  /* Invite receipt: shown when the relay is in outbox mode (no real email
     left the server) — the temp password and link must be handed over. */
  function inviteCard(d) {
    const box = document.createElement('span');
    box.style.cssText =
      'display:block;border:1px solid rgba(var(--acid-rgb),.45);background:rgba(var(--acid-rgb),.06);padding:.8rem;margin-top:.5rem;border-radius:8px';
    const line = (html, style) => {
      const s = document.createElement('span');
      s.style.cssText = 'display:block;' + (style || '');
      s.innerHTML = html;
      box.appendChild(s);
      return s;
    };
    line('// NO EMAIL SENT — SHARE THESE DIRECTLY', 'font-size:.68rem;letter-spacing:.14em;color:var(--acid)');
    line(esc(d.message), 'margin-top:.5rem;font-size:.78rem;line-height:1.6');

    if (d.devPassword) {
      line('TEMPORARY PASSWORD', 'margin-top:.8rem;font-size:.66rem;letter-spacing:.14em;opacity:.7');
      const pwRow = document.createElement('span');
      pwRow.style.cssText = 'display:flex;gap:.6rem;align-items:center;margin-top:.3rem;flex-wrap:wrap';
      const pw = document.createElement('code');
      pw.textContent = d.devPassword;
      pw.style.cssText = 'font-size:1.05rem;letter-spacing:.08em;color:var(--acid);font-weight:700';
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
    }

    if (d.verifyUrl) {
      line('VERIFICATION LINK', 'margin-top:.8rem;font-size:.66rem;letter-spacing:.14em;opacity:.7');
      const vRow = document.createElement('span');
      vRow.style.cssText = 'display:flex;gap:.6rem;align-items:center;margin-top:.3rem;flex-wrap:wrap';
      const v = document.createElement('code');
      v.textContent = d.verifyUrl;
      v.style.cssText = 'font-size:.68rem;word-break:break-all;color:var(--cyan)';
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
    }
    return box;
  }

  const BLURBS = {
    admin: 'Full clearance. Approve access requests, manage the inventory and keep the booking board honest.',
    student: 'Book headsets, join build nights and sign out test gear. Break things, report back.',
    faculty: 'Review student builds, mentor teams and reserve the volume for crits and demos.',
  };

  const ROLE_DEFAULTS = {
    admin: { events: true, people: true, content: true },
    faculty: { events: true, people: false, content: true },
    student: { events: false, people: false, content: false },
  };
  const PERM_LABELS = { events: 'events', people: 'people', content: 'content' };

  let ME = null;
  let PERMS = { events: false, people: false, content: false };
  const loaded = { overview: false, events: false, people: false };
  let evEditId = null;
  let pendingAvatar; // undefined = unchanged · null = removed · string = new image

  /* ---------------- small UI helpers ---------------- */

  function toast(msg, kind) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind === 'err' ? ' toast--err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('is-on'));
    setTimeout(() => {
      t.classList.remove('is-on');
      setTimeout(() => t.remove(), 450);
    }, 3400);
  }

  function showErr(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
  }
  function clearErr(el) {
    if (!el) return;
    el.classList.remove('is-on');
    el.textContent = '';
  }
  function showOk(el, nodeOrText) {
    if (!el) return;
    el.textContent = '';
    if (nodeOrText && nodeOrText.nodeType) el.appendChild(nodeOrText);
    else el.textContent = nodeOrText || '';
    el.hidden = false;
  }
  function hideOk(el) {
    if (el) el.hidden = true;
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.textContent;
      btn.disabled = true;
      btn.textContent = label || 'WORKING…';
    } else {
      btn.disabled = false;
      if (btn.dataset.label) btn.textContent = btn.dataset.label;
    }
  }
  function initial(name) {
    return String(name || '?').trim().charAt(0).toUpperCase() || '?';
  }
  function setAvatar(el, name, src) {
    if (!el) return;
    if (src) {
      el.classList.add('avatar--img');
      el.innerHTML = '<img src="' + esc(src) + '" alt="">';
    } else {
      el.classList.remove('avatar--img');
      el.textContent = initial(name);
    }
  }
  function fmtWhen(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch (e) {
      return String(ts).slice(0, 16).replace('T', ' ');
    }
  }
  function statusPill(u) {
    if (!u.email_verified) return '<span class="pill pill--wait">AWAITING VERIFY</span>';
    if (u.must_change_password) return '<span class="pill pill--info">SET PASSWORD</span>';
    return '<span class="pill pill--ok">ACTIVE</span>';
  }
  function errOf(r, fallback) {
    return r
      .json()
      .catch(() => ({}))
      .then((d) => ({ ok: r.ok, status: r.status, data: d, error: d.error || fallback }));
  }

  /* ---------------- navigation ---------------- */

  function showSection(sec) {
    $$('.sec').forEach((s) => { s.hidden = s.id !== 'sec-' + sec; });
    $$('.nav__btn').forEach((b) => b.classList.toggle('is-on', b.dataset.sec === sec));
    if (sec === 'overview') loadOverview();
    if (sec === 'events' && !loaded.events) loadEvents();
    if (sec === 'people' && !loaded.people) loadPeople();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $('#nav').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav__btn');
    if (btn) showSection(btn.dataset.sec);
  });
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) showSection(go.dataset.go);
  });

  /* ---------------- overview ---------------- */

  function loadOverview() {
    if (loaded.overview) return;
    loaded.overview = true;

    mirageApi
      .fetch('/api/admin/stats')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        $('#stEvents').textContent = d.events ?? '–';
        $('#stUsers').textContent = d.users ?? '–';
        $('#stProjects').textContent = d.projects ?? '–';
        $('#stTeam').textContent = d.team ?? '–';
        $('#stActivity').textContent = d.activity ?? '–';
        $('#stBackup').textContent = d.lastBackup && d.lastBackup !== 'Never' ? String(d.lastBackup).slice(0, 10) : 'Never';
        $('#ovStats').hidden = false;
      })
      .catch(() => { /* non-admin: stats stay hidden */ });

    mirageApi
      .fetch('/api/auth/activity')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        const rows = (d.items || []).slice(0, 10);
        if (!rows.length) return;
        $('#ovFeed').innerHTML = rows
          .map((a) => '<li><span>' + esc(a.action) + '</span><time>' + esc(fmtWhen(a.timestamp)) + '</time></li>')
          .join('');
        $('#ovFeedCard').hidden = false;
      })
      .catch(() => { /* admin-only */ });
  }

  /* ---------------- events ---------------- */

  function loadEvents() {
    loaded.events = true;
    mirageApi
      .fetch('/api/events?status=all&limit=120')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => renderEvents(d.items || []))
      .catch(() => {
        $('#evRows').innerHTML = '<tr><td colspan="5" class="ftab__empty">Could not load events.</td></tr>';
      });
  }

  function renderEvents(items) {
    $('#evCount').textContent = items.length;
    const tbody = $('#evRows');
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="ftab__empty">No events yet — create the first one.</td></tr>';
      return;
    }
    tbody.innerHTML = items
      .map((ev) => {
        const st =
          ev.status === 'past'
            ? '<span class="pill">PAST</span>'
            : '<span class="pill pill--info">UPCOMING</span>';
        return (
          '<tr data-id="' + esc(ev.id) + '">' +
          '<td><strong>' + esc(ev.name) + '</strong>' +
          (ev.description ? '<div class="cellsub">' + esc(String(ev.description).slice(0, 90)) + '</div>' : '') +
          '</td>' +
          '<td>' + esc(ev.date || '—') + (ev.time ? '<div class="cellsub">' + esc(ev.time) + '</div>' : '') + '</td>' +
          '<td>' + esc(ev.location || '—') + '</td>' +
          '<td>' + st + '</td>' +
          '<td class="ftab__act"><span class="rowbtns">' +
          '<button class="btn btn--ghost tbtn" type="button" data-act="edit">Edit</button>' +
          '<button class="btn btn--ghost tbtn tbtn--danger" type="button" data-act="del">Delete</button>' +
          '</span></td></tr>'
        );
      })
      .join('');
  }

  function openEventForm(ev) {
    evEditId = ev ? ev.id : null;
    $('#evFormKick').textContent = ev ? 'EDIT EVENT' : 'NEW EVENT';
    $('#evName').value = ev ? ev.name || '' : '';
    $('#evDate').value = ev ? ev.date || '' : '';
    $('#evTime').value = ev ? ev.time || '' : '';
    $('#evLoc').value = ev ? ev.location || '' : 'XR-128';
    $('#evStatus').value = ev && ev.status === 'past' ? 'past' : 'upcoming';
    $('#evImage').value = ev ? ev.image_url || '' : '';
    $('#evReg').value = ev ? ev.registration_url || '' : '';
    $('#evDesc').value = ev ? ev.description || '' : '';
    clearErr($('#evErr'));
    hideOk($('#evOk'));
    $('#evFormCard').hidden = false;
    $('#evFormCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => $('#evName').focus(), 300);
  }

  function closeEventForm() {
    $('#evFormCard').hidden = true;
    evEditId = null;
    $('#evForm').reset();
    clearErr($('#evErr'));
    hideOk($('#evOk'));
  }

  $('#evNew').addEventListener('click', () => openEventForm(null));
  $('#evCancel').addEventListener('click', closeEventForm);

  $('#evForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#evErr');
    clearErr(err);
    hideOk($('#evOk'));
    const name = $('#evName').value.trim();
    if (!name) { showErr(err, 'Event name is required.'); return; }

    const body = JSON.stringify({
      name,
      date: $('#evDate').value.trim(),
      time: $('#evTime').value.trim(),
      location: $('#evLoc').value.trim(),
      status: $('#evStatus').value === 'past' ? 'past' : 'upcoming',
      image_url: $('#evImage').value.trim(),
      registration_url: $('#evReg').value.trim(),
      description: $('#evDesc').value.trim(),
    });

    const btn = $('#evSave');
    busy(btn, true, evEditId ? 'SAVING…' : 'CREATING…');
    const url = evEditId ? '/api/events/' + encodeURIComponent(evEditId) : '/api/events';
    mirageApi
      .fetch(url, { method: evEditId ? 'PUT' : 'POST', body })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Could not save the event.');
        toast(evEditId ? 'Event updated.' : 'Event created.');
        closeEventForm();
        loaded.events = false;
        loadEvents();
      })
      .catch((ex) => showErr(err, ex.message))
      .finally(() => busy(btn, false));
  });

  $('#evImageFile').addEventListener('change', () => {
    const file = $('#evImageFile').files && $('#evImageFile').files[0];
    $('#evImageFile').value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    const err = $('#evErr');
    clearErr(err);
    mirageApi
      .fetch('/api/upload?folder=events', { method: 'POST', body: fd })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Upload failed.');
        $('#evImage').value = r.data.url || '';
        toast('Image uploaded.');
      })
      .catch((ex) => showErr(err, ex.message));
  });

  $('#evRows').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('tr');
    const id = row && row.dataset.id;
    if (!id) return;
    if (btn.dataset.act === 'edit') {
      mirageApi
        .fetch('/api/events/' + encodeURIComponent(id))
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((ev) => openEventForm(ev))
        .catch(() => toast('Could not open that event.', 'err'));
    } else if (btn.dataset.act === 'del') {
      const name = (row.querySelector('strong') || {}).textContent || 'this event';
      if (!confirm('Delete “' + name + '”? This removes it from the public site too.')) return;
      busy(btn, true, '…');
      mirageApi
        .fetch('/api/events/' + encodeURIComponent(id), { method: 'DELETE' })
        .then(errOf)
        .then((r) => {
          if (!r.ok) throw new Error(r.error || 'Could not delete the event.');
          toast('Event deleted.');
          loadEvents();
        })
        .catch((ex) => { toast(ex.message, 'err'); busy(btn, false); });
    }
  });

  /* ---------------- people ---------------- */

  function loadPeople() {
    loaded.people = true;
    mirageApi
      .fetch('/api/people')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => renderPeople(d.items || []))
      .catch((ex) => {
        $('#ppRows').innerHTML = '<tr><td colspan="5" class="ftab__empty">' +
          esc(ex && ex.message === 'forbidden' ? 'No access.' : 'Could not load members.') + '</td></tr>';
      });
  }

  function renderPeople(items) {
    $('#ppCount').textContent = items.length;
    const tbody = $('#ppRows');
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="ftab__empty">No members yet.</td></tr>';
      return;
    }
    tbody.innerHTML = items
      .map((u) => {
        const roleOpts = ['student', 'faculty', 'admin']
          .map((r) => '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + r.toUpperCase() + '</option>')
          .join('');
        const p = u.effective || ROLE_DEFAULTS[u.role] || ROLE_DEFAULTS.student;
        const chk = (key) =>
          '<label class="chk"><input type="checkbox" data-p="' + key + '"' +
          (p[key] ? ' checked' : '') + (u.is_self ? ' disabled' : '') + '> ' +
          PERM_LABELS[key] + '</label>';
        const actions = [];
        if (u.invite_pending) {
          actions.push('<button class="btn btn--ghost tbtn" type="button" data-act="resend">Resend invite</button>');
        }
        if (!u.is_self) {
          actions.push('<button class="btn btn--ghost tbtn tbtn--danger" type="button" data-act="del">Remove</button>');
        }
        return (
          '<tr data-id="' + esc(u.id) + '">' +
          '<td><span class="pmember">' +
          '<span class="avatar avatar--sm">' + (u.avatar
            ? '<img src="' + esc(u.avatar) + '" alt="">'
            : esc(initial(u.name))) + '</span>' +
          '<span><strong>' + esc(u.name) + (u.is_self ? ' <em class="you">YOU</em>' : '') + '</strong>' +
          '<div class="cellsub">' + esc(u.email) + '</div></span></span></td>' +
          '<td><select class="roleSel"' + (u.is_self ? ' disabled' : '') + '>' + roleOpts + '</select></td>' +
          '<td>' + statusPill(u) + '</td>' +
          '<td><span class="permcell">' + chk('events') + chk('people') + chk('content') + '</span></td>' +
          '<td class="ftab__act"><span class="rowbtns">' + actions.join('') + '</span></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function refreshPeople() {
    loaded.people = false;
    loadPeople();
  }

  function syncFormPerms() {
    const d = ROLE_DEFAULTS[$('#ppRole').value] || ROLE_DEFAULTS.student;
    $('#ppPE').checked = d.events;
    $('#ppPP').checked = d.people;
    $('#ppPC').checked = d.content;
  }

  $('#ppNew').addEventListener('click', () => {
    const card = $('#ppFormCard');
    card.hidden = !card.hidden;
    if (!card.hidden) {
      $('#ppForm').reset();
      $('#ppPasswordField').hidden = true;
      syncFormPerms();
      clearErr($('#ppErr'));
      hideOk($('#ppOk'));
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => $('#ppName').focus(), 300);
    }
  });
  $('#ppCancel').addEventListener('click', () => { $('#ppFormCard').hidden = true; });
  $('#ppRole').addEventListener('change', syncFormPerms);
  $('#ppMode').addEventListener('change', () => {
    $('#ppPasswordField').hidden = $('#ppMode').value !== 'password';
  });

  $('#ppForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#ppErr');
    clearErr(err);
    hideOk($('#ppOk'));
    const name = $('#ppName').value.trim();
    const email = $('#ppEmail').value.trim();
    const role = $('#ppRole').value;
    const mode = $('#ppMode').value;
    const password = $('#ppPassword').value;
    if (!name) { showErr(err, 'Enter the person’s name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showErr(err, 'Enter a valid email address.'); return; }
    if (mode === 'password' && password.length < 8) {
      showErr(err, 'Initial password must be at least 8 characters.'); return;
    }
    if (role === 'admin' && ME.role !== 'admin') {
      showErr(err, 'Only an admin can create admin accounts.'); return;
    }

    const body = JSON.stringify({
      name, email, role, mode,
      ...(mode === 'password' ? { password } : {}),
      permissions: { events: $('#ppPE').checked, people: $('#ppPP').checked, content: $('#ppPC').checked },
    });

    const btn = $('#ppSave');
    busy(btn, true, 'ADDING…');
    mirageApi
      .fetch('/api/people', { method: 'POST', body })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Could not add this person.');
        const okBox = $('#ppOk');
        if (r.data.devPassword && r.data.verifyUrl) showOk(okBox, inviteCard(r.data));
        else showOk(okBox, r.data.message || 'Added.');
        $('#ppForm').reset();
        $('#ppPasswordField').hidden = true;
        syncFormPerms();
        refreshPeople();
        toast('Person added.');
      })
      .catch((ex) => showErr(err, ex.message))
      .finally(() => busy(btn, false));
  });

  function patchPerson(id, payload, row) {
    return mirageApi
      .fetch('/api/people/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Could not update this member.');
        toast('Updated.');
        refreshPeople();
        return r;
      })
      .catch((ex) => {
        toast(ex.message, 'err');
        if (row) refreshPeople(); // revert optimistic UI
        throw ex;
      });
  }

  $('#ppRows').addEventListener('change', (e) => {
    const row = e.target.closest('tr');
    if (!row || !row.dataset.id) return;
    const id = row.dataset.id;
    const u = row.querySelector('strong');

    if (e.target.classList.contains('roleSel')) {
      const role = e.target.value;
      if (!confirm('Change ' + (u ? u.textContent.replace('YOU', '').trim() : 'this member') + ' to ' + role.toUpperCase() + '?')) {
        refreshPeople();
        return;
      }
      patchPerson(id, { role }).catch(() => {});
      return;
    }

    if (e.target.dataset && e.target.dataset.p) {
      const payload = {
        permissions: {
          events: !!row.querySelector('[data-p="events"]').checked,
          people: !!row.querySelector('[data-p="people"]').checked,
          content: !!row.querySelector('[data-p="content"]').checked,
        },
      };
      patchPerson(id, payload).catch(() => {});
    }
  });

  $('#ppRows').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('tr');
    const id = row && row.dataset.id;
    if (!id) return;
    const nameEl = row.querySelector('strong');
    const name = nameEl ? nameEl.textContent.replace('YOU', '').trim() : 'this member';

    if (btn.dataset.act === 'del') {
      if (!confirm('Remove ' + name + ' from MIRAGE? They will be signed out immediately.')) return;
      busy(btn, true, '…');
      mirageApi
        .fetch('/api/people/' + encodeURIComponent(id), { method: 'DELETE' })
        .then(errOf)
        .then((r) => {
          if (!r.ok) throw new Error(r.error || 'Could not remove this member.');
          toast(name + ' removed.');
          refreshPeople();
        })
        .catch((ex) => { toast(ex.message, 'err'); busy(btn, false); });
      return;
    }

    if (btn.dataset.act === 'resend') {
      busy(btn, true, 'SENDING…');
      mirageApi
        .fetch('/api/people/' + encodeURIComponent(id) + '/resend', { method: 'POST' })
        .then(errOf)
        .then((r) => {
          if (!r.ok) throw new Error(r.error || 'Could not re-send the invite.');
          const card = $('#ppFormCard');
          card.hidden = false;
          clearErr($('#ppErr'));
          if (r.data.devPassword && r.data.verifyUrl) showOk($('#ppOk'), inviteCard(r.data));
          else showOk($('#ppOk'), r.data.message || 'Invite re-sent.');
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          toast('Invite re-sent.');
          refreshPeople();
        })
        .catch((ex) => toast(ex.message, 'err'))
        .finally(() => busy(btn, false));
    }
  });

  /* ---------------- profile ---------------- */

  function resizeImage(file, max) {
    max = max || 256;
    return new Promise((resolve, reject) => {
      if (!file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('Choose an image file (PNG, JPEG, WebP or GIF).'));
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        reject(new Error('Image must be under 8 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not decode that image.'));
        img.onload = () => {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#06060a';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function prefillProfile() {
    const name = ME.name || ME.username || '?';
    setAvatar($('#pfAvatar'), name, ME.avatar);
    $('#pfWhoName').textContent = name;
    $('#pfWhoRole').textContent = ME.role || 'student';
    $('#pfName').value = ME.name || '';
    $('#pfUser').value = ME.username || '';
    $('#pfEmail').value = ME.email || '—';
    $('#pfRole').textContent = (ME.role || 'student').toUpperCase();
    $('#pfVer').textContent = ME.emailVerified ? 'Yes' : 'No — pending invite';
    $('#pfLast').textContent = fmtWhen(ME.last_login);
    $('#pfPicClear').hidden = !ME.avatar;
    pendingAvatar = undefined;
    clearErr($('#pfErr'));
    hideOk($('#pfOk'));
  }

  $('#pfPic').addEventListener('change', () => {
    const file = $('#pfPic').files && $('#pfPic').files[0];
    $('#pfPic').value = '';
    if (!file) return;
    clearErr($('#pfErr'));
    resizeImage(file)
      .then((dataUrl) => {
        pendingAvatar = dataUrl;
        setAvatar($('#pfAvatar'), ME.name, dataUrl);
        $('#pfPicClear').hidden = false;
        toast('Picture ready — click “Save profile” to apply.');
      })
      .catch((ex) => showErr($('#pfErr'), ex.message));
  });

  $('#pfPicClear').addEventListener('click', () => {
    pendingAvatar = null;
    setAvatar($('#pfAvatar'), ME.name, null);
    $('#pfPicClear').hidden = true;
  });

  $('#pfForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#pfErr');
    clearErr(err);
    hideOk($('#pfOk'));
    const name = $('#pfName').value.trim();
    const username = $('#pfUser').value.trim();
    if (!name) { showErr(err, 'Display name cannot be empty.'); return; }
    if (!/^[a-z0-9._@+-]{3,80}$/i.test(username)) {
      showErr(err, 'Username must be 3–80 characters: letters, numbers and . _ + - @ only.');
      return;
    }
    const body = { name, username };
    if (pendingAvatar !== undefined) body.avatar = pendingAvatar;

    const btn = $('#pfSave');
    busy(btn, true, 'SAVING…');
    mirageApi
      .fetch('/api/auth/profile', { method: 'POST', body: JSON.stringify(body) })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Could not save your profile.');
        const u = r.data.user || {};
        ME.name = u.name;
        ME.username = u.username;
        if (Object.prototype.hasOwnProperty.call(u, 'avatar')) ME.avatar = u.avatar;
        pendingAvatar = undefined;
        prefillProfile();
        $('#sideName').textContent = ME.name || ME.username;
        setAvatar($('#sideAvatar'), ME.name, ME.avatar);
        $('#ovWTitle').textContent = ME.name || ME.username;
        $('#ovWUser').textContent = ME.username;
        $('#portalFoot').textContent = 'SIGNED IN AS ' + String(ME.username).toUpperCase() + ' · XR-128';
        showOk($('#pfOk'), 'Profile saved.');
        toast('Profile updated.');
      })
      .catch((ex) => showErr(err, ex.message))
      .finally(() => busy(btn, false));
  });

  $('#pwForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#pwErr');
    clearErr(err);
    hideOk($('#pwOk'));
    const cur = $('#pwCur').value;
    const next = $('#pwNew').value;
    const next2 = $('#pwNew2').value;
    if (next.length < 8) { showErr(err, 'New password must be at least 8 characters.'); return; }
    if (next !== next2) { showErr(err, 'Passwords do not match.'); return; }

    const btn = $('#pwSave');
    busy(btn, true, 'UPDATING…');
    mirageApi
      .fetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: cur, newPassword: next }),
      })
      .then(errOf)
      .then((r) => {
        if (!r.ok) throw new Error(r.error || 'Could not update the password.');
        $('#pwForm').reset();
        showOk($('#pwOk'), 'Password updated.');
        toast('Password updated.');
      })
      .catch((ex) => showErr(err, ex.message))
      .finally(() => busy(btn, false));
  });

  /* ---------------- first-login gate ---------------- */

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
      clearErr(err);
      const current = $('#gateCurrent').value;
      const next = $('#gateNew').value;
      const next2 = $('#gateNew2').value;
      if (next.length < 8) { showErr(err, 'New password must be at least 8 characters.'); return; }
      if (next !== next2) { showErr(err, 'Passwords do not match.'); return; }
      const btn = $('#gateSave');
      busy(btn, true, 'SAVING…');
      mirageApi
        .fetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword: current, newPassword: next }),
        })
        .then((r) => r.json().catch(() => ({})).then((d) => ({ r, d })))
        .then(({ r, d }) => {
          if (!r.ok) throw new Error(d.error || 'Could not update password.');
          location.reload();
        })
        .catch((ex) => { showErr(err, ex.message); busy(btn, false); });
    });
    $('#gateLogout').addEventListener('click', logout);
    $('#gateLogout2').addEventListener('click', logout);
    if (user.mustChangePassword) showGate(user);
  }

  /* ---------------- logout ---------------- */

  function logout() {
    const btn = $('#logoutBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'LOGGING OUT…'; }
    mirageApi.fetch('/api/auth/logout', { method: 'POST' })
      .then(() => { mirageApi.setToken(''); location.assign('/login'); })
      .catch(() => { mirageApi.setToken(''); location.assign('/login'); });
  }
  $('#logoutBtn').addEventListener('click', logout);

  /* ---------------- boot ---------------- */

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
      PERMS = u.permissions || ROLE_DEFAULTS[role] || ROLE_DEFAULTS.student;

      const name = u.name || u.username;
      setAvatar($('#sideAvatar'), name, u.avatar);
      $('#sideName').textContent = name;
      $('#sideRole').textContent = role.toUpperCase();
      $('#topRole').textContent = role.toUpperCase() + ' DASHBOARD';

      $$('.nav__btn[data-perm]').forEach((b) => {
        b.hidden = !PERMS[b.dataset.perm];
      });
      $('#ovGoEvents').hidden = !PERMS.events;

      $('#ovBlurb').textContent = BLURBS[role] || BLURBS.student;
      $('#ovWTitle').textContent = name;
      $('#ovWMsg').textContent = BLURBS[role] || BLURBS.student;
      $('#ovWUser').textContent = u.username;
      $('#ovWEmail').textContent = u.email || '—';
      $('#ovWRole').textContent = role.toUpperCase();
      $('#ovWLast').textContent = fmtWhen(u.last_login);
      $('#portalFoot').textContent = 'SIGNED IN AS ' + String(u.username).toUpperCase() + ' · XR-128';

      prefillProfile();
      $('#dash').hidden = false;
      initGate(u);
      showSection('overview');
    })
    .catch(() => location.replace('/login'));
})();
