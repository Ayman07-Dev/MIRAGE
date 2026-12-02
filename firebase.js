/* MIRAGE — Firebase client bootstrap (firebase.js, modular SDK v13)
   Load order: firebase.src.js (config) -> firebase.js (this module).
   Exposes window.mirageFirebase and fires a "firebase-ready" event. */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js';

try {
  if (!window.FIREBASE_CONFIG) {
    throw new Error('firebase.src.js must be loaded before firebase.js');
  }
  const app = initializeApp(window.FIREBASE_CONFIG);
  window.mirageFirebase = app;
  window.dispatchEvent(new CustomEvent('firebase-ready', { detail: app }));
  console.log('[firebase] initialized for project', app.options.projectId);
} catch (e) {
  console.error('[firebase]', e && e.message ? e.message : e);
}
