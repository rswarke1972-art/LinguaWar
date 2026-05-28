import { initFirebase, isFirebaseEnabled, getDb, collection, query, where, onSnapshot } from './firebase.js';
import {
  watchAuth,
  ensureAnonymousAuth,
  createPlayerProfile,
  getPlayerProfile,
  loadLocalProfile,
  setOnline,
  logout
} from './auth.js';
import { loadQuestions } from './questions.js';
import { findMatch, cancelMatchmaking } from './matchmaking.js';
import { leaveMatch, handleTypingSubmit } from './game.js';
import { subscribeLeaderboard, stopLeaderboard } from './leaderboard.js';
import * as ui from './ui.js';
import { initMobile } from './mobile.js';

let lbUnsub = null;
let eventsBound = false;

function boot() {
  initMobile();
  bindEvents();
  initApp();
}

async function initApp() {
  try {
    await loadQuestions();
  } catch (err) {
    console.warn('[LinguaWar] Could not load questions.json', err);
  }

  const firebaseReady = await initFirebase();

  if (firebaseReady) {
    try {
      await ensureAnonymousAuth();
      watchAuth(onAuthChange);
      listenOnlineCount();
    } catch (err) {
      console.warn('[LinguaWar] Firebase auth failed', err);
      applyOfflineLanding();
    }
  } else {
    applyOfflineLanding();
  }

  ui.hideLoading();
}

function applyOfflineLanding() {
  const local = loadLocalProfile();
  if (local?.username) {
    ui.renderProfile(local);
    ui.showScreen('dashboard');
  } else {
    ui.showScreen('landing');
  }
}

function onAuthChange(user, profile) {
  if (!isFirebaseEnabled()) return;

  if (!user) {
    ui.showScreen('landing');
    return;
  }
  if (profile?.username) {
    ui.renderProfile(profile);
    ui.showScreen('dashboard');
    setOnline(true);
  } else {
    ui.showScreen('onboarding');
  }
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;

  document.getElementById('btn-play-now')?.addEventListener('click', onPlayNow);
  document.getElementById('btn-leaderboard-landing')?.addEventListener('click', () => openLeaderboard());
  document.getElementById('btn-leaderboard-dash')?.addEventListener('click', () => openLeaderboard());
  document.getElementById('btn-how-to-play')?.addEventListener('click', () => ui.openHowToPlay());
  document.getElementById('btn-lb-back')?.addEventListener('click', () => closeLeaderboard());

  document.getElementById('onboarding-form')?.addEventListener('submit', onOnboardingSubmit);

  document.querySelectorAll('.mode-card').forEach((card) => {
    card.addEventListener('click', () => ui.setSelectedMode(card.dataset.mode));
  });

  document.getElementById('btn-find-match')?.addEventListener('click', startMatchmaking);
  document.getElementById('btn-cancel-match')?.addEventListener('click', async () => {
    await cancelMatchmaking();
    ui.setMatchmakingVisible(false);
    ui.toast('Matchmaking cancelled');
  });

  document.getElementById('btn-results-home')?.addEventListener('click', () => {
    leaveMatch();
    ui.showScreen(getPlayerProfile()?.username ? 'dashboard' : 'landing');
  });

  document.getElementById('btn-results-rematch')?.addEventListener('click', () => {
    leaveMatch();
    ui.showScreen('dashboard');
    if (ui.getSelectedMode()) startMatchmaking();
  });

  document.getElementById('btn-signout')?.addEventListener('click', async () => {
    await logout();
    ui.showScreen('landing');
    ui.toast('Signed out');
  });

  document.getElementById('answer-typing')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = document.getElementById('typing-input')?.value;
    handleTypingSubmit(val);
  });

  document.addEventListener('visibilitychange', () => {
    if (!isFirebaseEnabled()) return;
    if (document.visibilityState === 'visible') setOnline(true);
    else setOnline(false);
  });
}

async function onPlayNow() {
  if (isFirebaseEnabled()) {
    try {
      await ensureAnonymousAuth();
    } catch (err) {
      console.warn('[LinguaWar] Auth skipped', err);
    }
  }

  const profile = getPlayerProfile() || loadLocalProfile();
  if (profile?.username) {
    ui.renderProfile(profile);
    ui.showScreen('dashboard');
  } else {
    ui.showScreen('onboarding');
  }
}

async function onOnboardingSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('input-username').value;
  const lang = document.getElementById('input-language').value;
  const errEl = document.getElementById('onboarding-error');
  errEl.classList.add('hidden');

  try {
    if (isFirebaseEnabled()) {
      await ensureAnonymousAuth();
    }
    const profile = await createPlayerProfile(username, lang);
    ui.renderProfile(profile);
    ui.showScreen('dashboard');
    ui.toast('Welcome to the arena, ' + profile.username + '!');
    if (!isFirebaseEnabled()) {
      ui.toast('Offline mode — configure Firebase for multiplayer');
    }
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

async function startMatchmaking() {
  if (!isFirebaseEnabled()) {
    ui.toast('Configure firebase-config.js for online battles');
    return;
  }

  const mode = ui.getSelectedMode();
  const profile = getPlayerProfile();
  if (!mode || !profile) {
    ui.toast('Select a mode first');
    return;
  }

  ui.setMatchmakingVisible(true, 'Scanning the arena…');
  try {
    await findMatch(mode, profile.username, profile.favoriteLanguage);
    ui.setMatchmakingVisible(true, 'Waiting for a rival to join…');
  } catch (err) {
    ui.setMatchmakingVisible(false);
    ui.toast(err.message || 'Matchmaking failed');
  }
}

export function openLeaderboard() {
  const profile = getPlayerProfile() || loadLocalProfile();
  ui.showScreen('leaderboard');
  stopLeaderboard();

  if (!isFirebaseEnabled()) {
    const rows = profile
      ? [{ rank: 1, uid: 'local', username: profile.username, xp: profile.xp || 0 }]
      : [];
    ui.renderLeaderboard(rows, 'local');
    return;
  }

  lbUnsub = subscribeLeaderboard((rows) => {
    ui.renderLeaderboard(rows, profile?.uid);
  });
}

function closeLeaderboard() {
  stopLeaderboard();
  lbUnsub = null;
  const profile = getPlayerProfile() || loadLocalProfile();
  ui.showScreen(profile?.username ? 'dashboard' : 'landing');
}

function listenOnlineCount() {
  if (!isFirebaseEnabled()) {
    ui.updateOnlineCount('—');
    return;
  }
  try {
    const db = getDb();
    const q = query(collection(db, 'players'), where('online', '==', true));
    onSnapshot(
      q,
      (snap) => ui.updateOnlineCount(snap.size),
      () => ui.updateOnlineCount('—')
    );
  } catch {
    ui.updateOnlineCount('—');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
