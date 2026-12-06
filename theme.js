/* ═══════════════════════════════════════════════════════════
   MIRAGE — theme switcher
   Persists to localStorage; applies before first paint via the
   inline bootstrap in <head> (see applyTheme() there).
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var KEY = 'mirage_theme';

  var THEMES = [
    { id: 'violet',   label: 'Violet',   sw: ['#c084fc', '#7aa7ff', '#ff5fc8'] },
    { id: 'signal',   label: 'Signal',   sw: ['#c8ff2e', '#35e7ff', '#ff2d7a'] },
    { id: 'daylight', label: 'Daylight', sw: ['#a01226', '#f8f3f1', '#2b1116'] }
  ];

  function current() {
    var t;
    try { t = localStorage.getItem(KEY); } catch (e) { t = null; }
    if (t === 'heat') t = 'violet'; /* retired palette → violet */
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === t) return t;
    return 'violet';
  }

  function apply(id) {
    document.documentElement.setAttribute('data-theme', id);
    try { localStorage.setItem(KEY, id); } catch (e) { /* private mode */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var c = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
      if (c) meta.setAttribute('content', c);
    }
    document.dispatchEvent(new CustomEvent('mirage:theme', { detail: { theme: id } }));
  }

  /* ── build the control into every .themeSlot on the page ── */
  function mount() {
    var slots = document.querySelectorAll('.themeSlot');
    if (!slots.length) return;
    var active = current();

    for (var s = 0; s < slots.length; s++) {
      (function (slot) {
        if (slot.dataset.built) return;
        slot.dataset.built = '1';

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'themeBtn';
        btn.setAttribute('aria-haspopup', 'true');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', 'Change colour theme');
        btn.innerHTML =
          '<span class="themeBtn__dots" aria-hidden="true">' +
          THEMES[0].sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') +
          '</span><span class="themeBtn__label">Theme</span>';

        var pop = document.createElement('div');
        pop.className = 'themePop';
        pop.setAttribute('role', 'menu');
        pop.innerHTML = '<p class="themePop__kick">Colour signal</p>' +
          THEMES.map(function (t) {
            return '<button type="button" class="themeOpt" role="menuitemradio" data-theme-id="' + t.id + '">' +
              '<span class="themeOpt__sw" aria-hidden="true">' +
              t.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') +
              '</span>' + t.label +
              '<span class="themeOpt__tick" aria-hidden="true">&#10003;</span></button>';
          }).join('');

        slot.appendChild(btn);
        slot.appendChild(pop);

        function close() {
          pop.classList.remove('is-open');
          btn.setAttribute('aria-expanded', 'false');
        }
        function open() {
          pop.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }

        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          pop.classList.contains('is-open') ? close() : open();
        });

        pop.addEventListener('click', function (e) {
          var opt = e.target.closest('.themeOpt');
          if (!opt) return;
          apply(opt.getAttribute('data-theme-id'));
          sync();
          close();
        });

        document.addEventListener('click', function (e) {
          if (!slot.contains(e.target)) close();
        });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') close();
        });

        slot._sync = function () {
          var a = current();
          var opts = pop.querySelectorAll('.themeOpt');
          for (var i = 0; i < opts.length; i++) {
            var on = opts[i].getAttribute('data-theme-id') === a;
            opts[i].classList.toggle('is-on', on);
            opts[i].setAttribute('aria-checked', on ? 'true' : 'false');
          }
          var t = THEMES.filter(function (x) { return x.id === a; })[0] || THEMES[0];
          btn.querySelector('.themeBtn__dots').innerHTML =
            t.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('');
          btn.setAttribute('aria-label', 'Change colour theme. Current: ' + t.label);
        };
      })(slots[s]);
    }
    sync();
  }

  function sync() {
    var slots = document.querySelectorAll('.themeSlot');
    for (var i = 0; i < slots.length; i++) if (slots[i]._sync) slots[i]._sync();
  }

  window.MIRAGE_THEME = { apply: apply, current: current, THEMES: THEMES };

  /* belt-and-braces: re-apply the saved theme on load so pages that
     skipped the <head> bootstrap still honour the choice */
  apply(current());

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
