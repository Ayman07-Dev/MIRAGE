/* ═══════════════════════════════════════════════════════════
   MIRAGE — main.js
   ═══════════════════════════════════════════════════════════ */
(() => {
'use strict';

const root  = document.documentElement;
const $     = (s, c = document) => c.querySelector(s);
const $$    = (s, c = document) => [...c.querySelectorAll(s)];
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE    = matchMedia('(pointer: fine)').matches;
const clamp   = (v, a, b) => Math.min(b, Math.max(a, v));
const GLYPHS  = '█▓▒░<>/#01';

/* ─────────────────────────────────────────────
   0 · SPLASH + BOOT — first visit, then ~1 in 4
   ───────────────────────────────────────────── */
(function boot(){
  const splash = $('#splash');
  const line = $('#splashLine'), bar = $('#splashBar'), pct = $('#splashPct');
  const booted = () => { root.classList.add('is-booted'); scrambleWordmark(); };
  const BOOT_MS = 1750;
  const LINES = ['BOOTING MIRAGE OS…','LOADING SPRITES…','CHECKING CHECKPOINTS…','OPENING XR-128'];
  let seen = false, force = false;
  try {
    seen = localStorage.getItem('mirage-seen') === '1';
    force = new URLSearchParams(location.search).get('splash') === '1';
  } catch (e) {}
  if ((!force && REDUCED) || !splash){ if (splash) splash.remove(); booted(); return; }
  if (!force && seen && Math.random() >= 0.25){ splash.remove(); booted(); return; }
  const t0 = performance.now();
  let li = 0;
  const liTimer = setInterval(() => {
    li = (li + 1) % LINES.length;
    if (line) line.textContent = LINES[li];
  }, 430);
  (function tick(t){
    const p = clamp((t - t0) / BOOT_MS, 0, 1);
    if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
    if (pct) pct.textContent = String(Math.round(p * 100)).padStart(2, '0');
    if (p < 1){ requestAnimationFrame(tick); return; }
    clearInterval(liTimer);
    try { localStorage.setItem('mirage-seen', '1'); } catch (e) {}
    splash.classList.add('is-done');
    setTimeout(() => { splash.remove(); booted(); }, 680);
  })(t0);
})();

/* ─────────────────────────────────────────────
   1 · SCROLL PROGRESS
   ───────────────────────────────────────────── */
const bar = $('.scrollbar-progress i');
function progress(){
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.width = (max > 0 ? (scrollY / max) * 100 : 0) + '%';
}

/* ─────────────────────────────────────────────
   2 · NAV — condense, active link, drawer
   ───────────────────────────────────────────── */
const nav = $('#nav');
function navState(){ nav.classList.toggle('is-scrolled', scrollY > 24); }

const burger = $('#burger');
const drawer = $('#drawer');

function setDrawer(open){
  burger.classList.toggle('is-open', open);
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  document.body.style.overflow = open ? 'hidden' : '';
}
$$('.drawer__grid a').forEach((a, i) => a.style.setProperty('--d', i));
burger.addEventListener('click', () => setDrawer(!drawer.classList.contains('is-open')));
$$('.drawer a').forEach(a => a.addEventListener('click', () => setDrawer(false)));
addEventListener('keydown', e => { if (e.key === 'Escape') setDrawer(false); });

/* active section highlighting */
const navLinks = $$('.nav__links a[data-nav]');
const sections = ['lab','divisions','arsenal','events','join']
  .map(id => document.getElementById(id)).filter(Boolean);

if ('IntersectionObserver' in window && sections.length){
  const spy = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      navLinks.forEach(a =>
        a.classList.toggle('is-active', a.getAttribute('href') === '#' + en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
  sections.forEach(s => spy.observe(s));
}

/* ─────────────────────────────────────────────
   3 · LAB STATUS PILL (local time)
   ───────────────────────────────────────────── */
const pill = $('#statusPill');
const pillText = $('[data-status-text]');
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const OPEN_DAYS = [1, 2, 3, 4, 5, 6]; // Mon–Sat, Sunday closed
const OPEN_FROM = 9.5;  // 09:30
const OPEN_TO = 17.5;   // 17:30
function updateStatus(){
  const now = new Date(), h = now.getHours() + now.getMinutes() / 60;
  const todayOpen = OPEN_DAYS.includes(now.getDay());
  const open = todayOpen && h >= OPEN_FROM && h < OPEN_TO;
  let label = 'LAB OPEN';
  if (!open) {
    if (todayOpen && h < OPEN_FROM) {
      label = 'CLOSED · OPENS 09:30';
    } else {
      let d = now.getDay();
      for (let i = 1; i <= 7; i++) { d = (d + 1) % 7; if (OPEN_DAYS.includes(d)) break; }
      label = 'CLOSED · ' + DAYS[d] + ' 09:30';
    }
  }
  pill.classList.toggle('is-closed', !open);
  pillText.textContent = label;
}
updateStatus();
setInterval(updateStatus, 60000);

/* ─────────────────────────────────────────────
   4 · CUSTOM CURSOR
   ───────────────────────────────────────────── */
if (FINE && !REDUCED){
  const cur = $('.cursor');
  const dot = $('.cursor__dot');
  const ring = $('.cursor__ring');
  let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, seen = false;

  addEventListener('pointermove', e => {
    mx = e.clientX; my = e.clientY;
    if (!seen){ seen = true; rx = mx; ry = my; root.classList.add('has-cursor'); }
    const t = e.target instanceof Element ? e.target : null;
    cur.classList.toggle('is-hot', !!(t && t.closest('a,button,input,select,textarea,.sched li,.ars tbody tr')));
  }, { passive: true });

  addEventListener('pointerdown', () => cur.classList.add('is-hot'));
  addEventListener('pointerup',   () => cur.classList.remove('is-hot'));
  addEventListener('pointerout',  e => { if (!e.relatedTarget) cur.classList.add('is-out'); });
  addEventListener('pointerover', () => cur.classList.remove('is-out'));

  (function loop(){
    rx += (mx - rx) * 0.16;
    ry += (my - ry) * 0.16;
    dot.style.transform  = `translate3d(${mx}px,${my}px,0)`;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    requestAnimationFrame(loop);
  })();
}

/* ─────────────────────────────────────────────
   5b · MAGNETIC BUTTONS (fine pointers only)
   ───────────────────────────────────────────── */
if (FINE && !REDUCED){
  $$('.btn').forEach(btn => {
    btn.addEventListener('pointermove', e => {
      const r = btn.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      btn.style.transform =
        `translate(${(dx / r.width * 10).toFixed(1)}px,${(dy / r.height * 12).toFixed(1)}px)`;
    });
    btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
  });
}

/* ─────────────────────────────────────────────
   5c · PIXEL FX — cursor trail, click bursts, PRESS START
   ───────────────────────────────────────────── */
/* read the live palette so particle FX track the active theme */
function pixPalette(){
  const cs = getComputedStyle(document.documentElement);
  const g = n => (cs.getPropertyValue(n) || '').trim();
  return [g('--acid'), g('--cyan'), g('--mag'), g('--paper'), g('--amber')]
    .filter(Boolean);
}
let PIX_COLORS = pixPalette();
const randPix = () => PIX_COLORS[(Math.random() * PIX_COLORS.length) | 0];
/* re-sample whenever the theme changes */
document.addEventListener('mirage:theme', () => { PIX_COLORS = pixPalette(); });

function burst(x, y){
  if (REDUCED) return;
  for (let i = 0; i < 12; i++){
    const s = document.createElement('i');
    s.className = 'pix-shard';
    s.style.setProperty('--c', randPix());
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    document.body.appendChild(s);
    const a = (i / 12) * Math.PI * 2 + Math.random() * 0.7;
    const d = 40 + Math.random() * 80;
    const anim = s.animate([
      { transform: 'translate(-50%,-50%) translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(-50%,-50%) translate(${(Math.cos(a) * d).toFixed(0)}px,${(Math.sin(a) * d).toFixed(0)}px) scale(0)`, opacity: 0 }
    ], { duration: 420 + Math.random() * 260, easing: 'steps(7)' });
    anim.onfinish = () => s.remove();
  }
}

document.addEventListener('pointerdown', e => burst(e.clientX, e.clientY), { passive: true });

if (FINE && !REDUCED){
  const POOL = 16;
  const pool = [];
  for (let i = 0; i < POOL; i++){
    const d = document.createElement('i');
    d.className = 'pix-trail';
    document.body.appendChild(d);
    pool.push(d);
  }
  let pi = 0, lx = -999, ly = -999;
  addEventListener('pointermove', e => {
    if (Math.hypot(e.clientX - lx, e.clientY - ly) < 26) return;
    lx = e.clientX; ly = e.clientY;
    const d = pool[pi = (pi + 1) % POOL];
    d.style.setProperty('--c', randPix());
    d.getAnimations().forEach(a => a.cancel());
    d.animate([
      { transform: `translate(${lx - 3}px,${ly - 3}px) scale(1)`, opacity: 1 },
      { transform: `translate(${lx - 3}px,${ly - 16}px) scale(.4)`, opacity: 0 }
    ], { duration: 460, easing: 'steps(6)' });
  }, { passive: true });
}

/* PRESS START — Enter key dives into the lab */
addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t instanceof Element && t.closest('input,textarea,select,button,a')) return;
  const lab = $('#lab');
  if (lab){ e.preventDefault(); lab.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' }); }
});

/* ─────────────────────────────────────────────
   5 · WORDMARK — aberration + mouse warble/ripple
   ───────────────────────────────────────────── */
const hero = $('.hero');
const wordmark = $('#wordmark');
const warbleDisp = $('#warbleDisp');
let wCur = 4, wTarget = 4, warbleRaf = null;
function warbleTick(){
  wCur += (wTarget - wCur) * 0.1;
  if (warbleDisp) warbleDisp.setAttribute('scale', wCur.toFixed(1));
  if (Math.abs(wTarget - wCur) > 0.05){
    warbleRaf = requestAnimationFrame(warbleTick);
  } else warbleRaf = null;
}
function warbleKick(){
  if (warbleRaf === null && !REDUCED) warbleRaf = requestAnimationFrame(warbleTick);
}
if (hero && wordmark && FINE && !REDUCED){
  hero.addEventListener('pointermove', e => {
    const r = wordmark.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = (e.clientX - cx) / (r.width / 2);
    const dy = (e.clientY - cy) / Math.max(r.height / 2, 1);
    const d = Math.min(1, Math.hypot(dx, dy * 0.7));
    const k = Math.pow(1 - d, 2.2);
    wTarget = 4 + k * 46;
    wCur = wTarget;
    if (warbleDisp) warbleDisp.setAttribute('scale', wCur.toFixed(1));
    wordmark.style.setProperty('--ab', (clamp(Math.abs(dx) * 9, 0, 8)).toFixed(2) + 'px');
  }, { passive: true });
  hero.addEventListener('pointerleave', () => {
    wordmark.style.setProperty('--ab', '0px');
    wTarget = 4;
    warbleKick();
  });
}

/* ─────────────────────────────────────────────
   6 · REVEALS + COUNTERS
   ───────────────────────────────────────────── */
function easeOutCubic(t){ return 1 - Math.pow(1 - t, 3); }

/* decode-scramble for display names on first reveal */
function scrambleText(el){
  const orig = el.textContent;
  const chars = [...orig];
  const t0 = performance.now(), dur = 650;
  (function fr(t){
    const p = clamp((t - t0) / dur, 0, 1);
    const n = Math.floor(p * chars.length);
    let out = '';
    for (let i = 0; i < chars.length; i++){
      const c = chars[i];
      out += (i < n || c === ' ' || c === ' ') ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.textContent = out;
    if (p < 1) requestAnimationFrame(fr); else el.textContent = orig;
  })(t0);
}

/* synchronized scramble — keeps wordmark main + reflection in match */
function scrambleWordmark(){
  if (REDUCED) return;
  const main = $('.wordmark__main .wordmark__word');
  const flip = $('.wordmark__word--flip');
  if (!main) return;
  const orig = main.textContent;
  const chars = [...orig];
  const t0 = performance.now(), dur = 900;
  (function fr(t){
    const p = clamp((t - t0) / dur, 0, 1);
    const n = Math.floor(p * chars.length);
    let out = '';
    for (let i = 0; i < chars.length; i++){
      const c = chars[i];
      out += (i < n || c === ' ') ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    main.textContent = out;
    if (flip) flip.textContent = out;
    if (p < 1) requestAnimationFrame(fr);
    else { main.textContent = orig; if (flip) flip.textContent = orig; }
  })(t0);
}

function runCounter(el){
  const target = +el.dataset.count;
  const suffix = el.dataset.suffix || '';
  if (REDUCED){ el.textContent = target + suffix; return; }
  const dur = 1500, t0 = performance.now();
  (function step(t){
    const p = clamp((t - t0) / dur, 0, 1);
    el.textContent = Math.round(target * easeOutCubic(p)) + (p === 1 ? suffix : '');
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}

const revealables = $$('[data-reveal]');
if ('IntersectionObserver' in window){
  const io = new IntersectionObserver((entries, obs) => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-in');
      $$('[data-count]', en.target).forEach(c => { if (!c.dataset.done){ c.dataset.done = 1; runCounter(c); } });
      if (!REDUCED) $$('.div__name, .sched__n, .sec__title', en.target).forEach(el => {
        if (!el.dataset.scrambled){ el.dataset.scrambled = 1; scrambleText(el); }
      });
      obs.unobserve(en.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -8% 0px' });
  revealables.forEach(el => io.observe(el));
} else {
  revealables.forEach(el => el.classList.add('is-in'));
  $$('[data-count]').forEach(runCounter);
}

/* ─────────────────────────────────────────────
   7 · ARSENAL FILTER
   ───────────────────────────────────────────── */
const filters = $$('.filter');
const rows    = $$('#arsenalTable tbody tr');
const empty   = $('#arsEmpty');
const countAll = $('[data-filter="all"] b');

if (countAll) countAll.textContent = rows.length;
rows.forEach((r, i) => r.style.setProperty('--i', i));

filters.forEach(btn => btn.addEventListener('click', () => {
  const cat = btn.dataset.filter;
  filters.forEach(b => {
    const on = b === btn;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', String(on));
  });
  let shown = 0;
  rows.forEach(r => {
    const hit = cat === 'all' || r.dataset.cat === cat;
    r.classList.toggle('is-hidden', !hit);
    r.classList.remove('row-in');
    if (hit){
      shown++;
      if (!REDUCED){
        r.style.animationDelay = (shown * 45) + 'ms';
        void r.offsetWidth;
        r.classList.add('row-in');
      }
    }
  });
  if (empty) empty.hidden = shown !== 0;
}));

/* ─────────────────────────────────────────────
   8b · JAM COUNTDOWN + LAB CLOCK
   ───────────────────────────────────────────── */
(function timers(){
  const jam = $('#jamCount');
  const JAM_T = new Date('2026-11-13T09:00:00').getTime();
  const pad = n => String(n).padStart(2, '0');
  function jamTick(){
    if (!jam) return;
    let s = Math.max(0, Math.floor((JAM_T - Date.now()) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600);  s -= h * 3600;
    const m = Math.floor(s / 60);    s -= m * 60;
    const set = (k, v) => {
      const el = jam.querySelector(`[data-cd="${k}"]`);
      if (!el) return;
      if (el.textContent !== pad(v) || k === 's'){
        el.textContent = pad(v);
        if (!REDUCED){ el.classList.remove('is-tick'); void el.offsetWidth; el.classList.add('is-tick'); }
      }
    };
    set('d', d); set('h', h); set('m', m); set('s', s);
  }
  const clock = $('#labClock');
  function clockTick(){
    if (!clock) return;
    const n = new Date();
    clock.textContent = 'LAB TIME ' + pad(n.getHours()) + ':' + pad(n.getMinutes()) + ':' + pad(n.getSeconds());
  }
  jamTick(); clockTick();
  setInterval(() => { jamTick(); clockTick(); }, 1000);
})();

/* ─────────────────────────────────────────────
   8 · ACCESS FORM
   ───────────────────────────────────────────── */
const form = $('#joinForm');
if (form){
  const ok = $('#formOk');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#f-name'), mail = $('#f-mail');
    let bad = false;
    [name, mail].forEach(f => {
      const invalid = !f.value.trim() ||
        (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.value.trim()));
      f.classList.toggle('is-err', invalid);
      if (invalid && !bad){ f.focus(); bad = true; }
    });
    if (bad) return;
    ok.hidden = false;
    const r = ok.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2);
    form.querySelectorAll('input,textarea,select,button').forEach(el => el.disabled = true);
  });
  form.addEventListener('input', e => e.target.classList?.remove('is-err'));
}

/* ─────────────────────────────────────────────
   9 · TERRAIN — heat-haze perspective grid
   ───────────────────────────────────────────── */
(function terrain(){
  const cv = $('#terrain');
  if (!cv) return;
  const ctx = cv.getContext('2d', { alpha: true });
  if (!ctx) return;

  const ROWS = 26, COLS = 22;
  const ZNEAR = 0.9, ZFAR = 34;
  const ZRATIO = ZFAR / ZNEAR;

  let w = 1, h = 1, dpr = 1;
  let phase = 0, last = performance.now();
  let raf = null;

  function resize(){
    const r = cv.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    dpr = Math.min(devicePixelRatio || 1, 1.75);
    w = Math.round(r.width);
    h = Math.round(r.height);
    cv.width  = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(0);
  }

  const K  = () => h * 0.9;            // vertical projection constant
  const F  = () => (0.99 * w) / 13;    // horizontal focal spread
  const CX = () => w / 2;

  /* sample the live palette so the grid tracks the active theme */
  const hexRgb = hex => {
    const v = (hex || '').trim().replace('#', '');
    if (v.length !== 6) return '255,255,255';
    const n = parseInt(v, 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  };
  let PAL = { acid: '200,255,46', cyan: '53,231,255', mag: '255,45,122', ink: '6,6,10' };
  function samplePalette(){
    const cs = getComputedStyle(document.documentElement);
    const g = n => hexRgb(cs.getPropertyValue(n));
    PAL = { acid: g('--acid'), cyan: g('--cyan'), mag: g('--mag'), ink: g('--ink') };
  }
  samplePalette();
  document.addEventListener('mirage:theme', samplePalette);

  const py = z => K() / z;
  const px = (wx, z) => CX() + (wx * F()) / z;

  // heat-shimmer displacement, snapped to a 4px pixel grid
  const SNAP = 4;
  const snap = v => Math.round(v / SNAP) * SNAP;
  function wobble(x, y, t){
    const k = 1 - y / h;
    return [
      snap(x + Math.sin(y * 0.035 + x * 0.011 + t * 1.5) * 8 * k),
      snap(y + Math.sin(x * 0.018 + t * 1.05) * 3 * k)
    ];
  }

  function draw(t){
    ctx.clearRect(0, 0, w, h);

    /* horizon glow */
    const glow = ctx.createLinearGradient(0, 0, 0, h * 0.34);
    glow.addColorStop(0,   `rgba(${PAL.cyan},.30)`);
    glow.addColorStop(.28, `rgba(${PAL.mag},.10)`);
    glow.addColorStop(1,   `rgba(${PAL.cyan},0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h * 0.34);
    ctx.globalCompositeOperation = 'source-over';

    ctx.lineWidth = 1;
    ctx.lineJoin  = 'miter';
    ctx.lineCap   = 'butt';

    /* ── vertical rails ── */
    for (let i = -COLS / 2; i <= COLS / 2; i++){
      const wx = i * (13 / (COLS / 2));
      ctx.beginPath();
      for (let s = 0; s <= 30; s++){
        const z = ZNEAR + (ZFAR - ZNEAR) * (s / 30);
        const raw = [px(wx, z), py(z)];
        const [x, y] = wobble(raw[0], raw[1], t);
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${PAL.cyan},.18)`;
      ctx.stroke();
    }

    /* ── depth rails (scrolling) ── */
    for (let i = 0; i < ROWS; i++){
      let f = i - phase;
      f = ((f % ROWS) + ROWS) % ROWS;
      const z = ZNEAR * Math.pow(ZRATIO, f / ROWS);
      const u = f / ROWS;                       // 0 near → 1 far
      const a = 0.34 * Math.pow(1 - u, 0.9) + 0.04;

      ctx.beginPath();
      for (let s = 0; s <= 56; s++){
        const wx = -13 + (26 * s) / 56;
        const raw = [px(wx, z), py(z)];
        const [x, y] = wobble(raw[0], raw[1], t);
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${PAL.acid},${a.toFixed(3)})`;
      ctx.lineWidth = u < 0.22 ? 1.5 : 1;
      ctx.stroke();
    }

    /* ── fade top into the page / settle bottom ── */
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.34);
    top.addColorStop(0, `rgba(${PAL.ink},.97)`);
    top.addColorStop(1, `rgba(${PAL.ink},0)`);
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h * 0.34);

    const bot = ctx.createLinearGradient(0, h * 0.36, 0, h);
    bot.addColorStop(0, `rgba(${PAL.ink},0)`);
    bot.addColorStop(1, `rgba(${PAL.ink},.96)`);
    ctx.fillStyle = bot;
    ctx.fillRect(0, h * 0.36, w, h * 0.64);
  }

  function frame(now){
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    phase += dt * 1.7;
    draw(now / 1000);
    raf = requestAnimationFrame(frame);
  }

  function start(){
    if (raf !== null || REDUCED || !heroVisible) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop(){
    if (raf !== null){ cancelAnimationFrame(raf); raf = null; }
  }

  const svgDef = document.querySelector('.svg-defs');
  const canPause = svgDef && typeof svgDef.pauseAnimations === 'function';
  let heroVisible = true;

  function syncHaze(){
    if (!canPause) return;
    if (heroVisible && !REDUCED && !document.hidden) svgDef.unpauseAnimations();
    else svgDef.pauseAnimations();
  }

  resize();
  addEventListener('resize', resize, { passive: true });

  if ('IntersectionObserver' in window){
    new IntersectionObserver(([en]) => {
      heroVisible = en.isIntersecting;
      heroVisible ? start() : stop();
      syncHaze();
    }, { threshold: 0 }).observe(cv);
  } else { start(); }

  document.addEventListener('visibilitychange', () => {
    document.hidden ? stop() : start();
    syncHaze();
  });

  start();
  syncHaze();
  if (REDUCED) draw(0.9);
})();

/* ─────────────────────────────────────────────
   10 · SCROLL LOOP
   ───────────────────────────────────────────── */
let ticking = false;
const heroInner = $('.hero__inner');
function parallax(){
  if (!heroInner || REDUCED) return;
  const y = scrollY, range = innerHeight;
  if (y > range * 1.2){ return; }
  heroInner.style.transform = `translate3d(0,${(y * 0.09).toFixed(1)}px,0)`;
  heroInner.style.opacity = Math.max(0, 1 - y / (range * 1.05)).toFixed(3);
}
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { progress(); navState(); parallax(); ticking = false; });
}, { passive: true });

progress();
navState();

/* smooth-scroll fallback for browsers without CSS smooth */
$$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  const t = document.querySelector(id);
  if (!t) return;
  e.preventDefault();
  t.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', id);
}));

})();


/* signed-in state: swap the login link for a dashboard link when signed in */
(function () {
  'use strict';
  try {
    if (!window.mirageApi || !mirageApi.token()) return;
    mirageApi.fetch('/api/auth/me')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.authenticated) return;
        document.querySelectorAll('a[href="/login"]').forEach(function (a) {
          a.setAttribute('href', '/portal');
          a.setAttribute('title', 'Open your dashboard');
          if (a.classList.contains('btn')) {
            a.textContent = 'Logged in';
          } else {
            a.innerHTML = '<span>06</span> Logged in';
          }
        });
      })
      .catch(function () { /* API unreachable - keep the login link */ });
  } catch (e) { /* storage unavailable */ }
})();
