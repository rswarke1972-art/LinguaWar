import { signInAnonymously, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  isFirebaseEnabled,
  getAuthInstance,
  getDb,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from './firebase.js';

const LOCAL_PROFILE_KEY = 'linguawar_profile';

const RANKS = [
  { min: 1000, name: 'Language Emperor', emoji: '🌍' },
  { min: 600, name: 'Master Interpreter', emoji: '👑' },
  { min: 300, name: 'Golden Polyglot', emoji: '🥇' },
  { min: 100, name: 'Silver Speaker', emoji: '🥈' },
  { min: 0, name: 'Bronze Linguist', emoji: '🥉' }
];

export function getRankFromXp(xp) {
  const x = Number(xp) || 0;
  for (const r of RANKS) {
    if (x >= r.min) return `${r.name} ${r.emoji}`;
  }
  return RANKS[RANKS.length - 1].name + ' ' + RANKS[RANKS.length - 1].emoji;
}

export function xpProgress(xp) {
  const thresholds = [0, 100, 300, 600, 1000, 1500];
  const x = Number(xp) || 0;
  let low = 0;
  let high = 100;
  for (let i = 0; i < thresholds.length - 1; i++) {
    if (x >= thresholds[i] && x < thresholds[i + 1]) {
      low = thresholds[i];
      high = thresholds[i + 1];
      break;
    }
    if (x >= thresholds[thresholds.length - 1]) {
      low = 1000;
      high = 1500;
    }
  }
  const pct = high === low ? 100 : ((x - low) / (high - low)) * 100;
  return Math.min(100, Math.max(0, pct));
}

let currentUser = null;
let playerProfile = null;

export function getCurrentUser() {
  return currentUser;
}

export function getPlayerProfile() {
  return playerProfile;
}

export function loadLocalProfile() {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveLocalProfile(data) {
  localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(data));
}

function clearLocalProfile() {
  localStorage.removeItem(LOCAL_PROFILE_KEY);
}

function applyLocalSession(profile) {
  if (!profile) {
    currentUser = null;
    playerProfile = null;
    return;
  }
  currentUser = { uid: profile.uid || 'local', isLocal: true };
  playerProfile = profile;
}

export function watchAuth(callback) {
  if (!isFirebaseEnabled()) {
    const local = loadLocalProfile();
    applyLocalSession(local);
    callback(currentUser, playerProfile);
    return () => {};
  }

  const auth = getAuthInstance();
  return onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      playerProfile = await fetchPlayer(user.uid);
      if (!playerProfile) {
        const local = loadLocalProfile();
        if (local?.username) playerProfile = { uid: user.uid, ...local };
      }
    } else {
      playerProfile = null;
    }
    callback(user, playerProfile);
  });
}

export async function ensureAnonymousAuth() {
  if (!isFirebaseEnabled()) {
    const local = loadLocalProfile();
    if (local) applyLocalSession(local);
    return currentUser || { uid: 'local-guest', isLocal: true };
  }
  const auth = getAuthInstance();
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function fetchPlayer(uid) {
  if (!isFirebaseEnabled()) return loadLocalProfile();
  const db = getDb();
  const snap = await getDoc(doc(db, 'players', uid));
  if (!snap.exists()) return null;
  return { uid, ...snap.data() };
}

export async function createPlayerProfile(username, favoriteLanguage) {
  const clean = username.trim().slice(0, 16);
  if (clean.length < 2) throw new Error('Username must be at least 2 characters');

  const data = {
    username: clean,
    favoriteLanguage,
    xp: 0,
    wins: 0,
    losses: 0,
    rank: 'Bronze Linguist',
    online: true
  };

  if (!isFirebaseEnabled()) {
    const profile = { uid: 'local', ...data };
    saveLocalProfile(profile);
    applyLocalSession(profile);
    return playerProfile;
  }

  const auth = getAuthInstance();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');

  const db = getDb();
  const payload = {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, 'players', user.uid), payload);
  await setDoc(
    doc(db, 'leaderboard', user.uid),
    {
      username: clean,
      xp: 0,
      wins: 0,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  saveLocalProfile({ uid: user.uid, ...data });
  playerProfile = { uid: user.uid, ...data };
  return playerProfile;
}

export async function setOnline(online) {
  if (!isFirebaseEnabled()) return;
  const user = getCurrentUser();
  if (!user || user.isLocal) return;
  const db = getDb();
  await updateDoc(doc(db, 'players', user.uid), {
    online,
    updatedAt: serverTimestamp()
  }).catch(() => {});
}

export async function applyMatchResult(won, xpGain) {
  if (!playerProfile) return;

  const xp = (playerProfile.xp || 0) + xpGain;
  const wins = (playerProfile.wins || 0) + (won ? 1 : 0);
  const losses = (playerProfile.losses || 0) + (won ? 0 : 1);
  const rank = getRankFromXp(xp).split(' ').slice(0, -1).join(' ');

  playerProfile = { ...playerProfile, xp, wins, losses, rank };

  if (!isFirebaseEnabled()) {
    saveLocalProfile(playerProfile);
    return playerProfile;
  }

  const user = getCurrentUser();
  if (!user || user.isLocal) {
    saveLocalProfile(playerProfile);
    return playerProfile;
  }

  const db = getDb();
  await updateDoc(doc(db, 'players', user.uid), {
    xp,
    wins,
    losses,
    rank,
    updatedAt: serverTimestamp()
  });

  await updateDoc(doc(db, 'leaderboard', user.uid), {
    username: playerProfile.username,
    xp,
    wins,
    updatedAt: serverTimestamp()
  });

  saveLocalProfile(playerProfile);
  return playerProfile;
}

export async function logout() {
  await setOnline(false);
  clearLocalProfile();
  currentUser = null;
  playerProfile = null;
  if (isFirebaseEnabled()) {
    try {
      await signOut(getAuthInstance());
    } catch {
      /* ignore */
    }
  }
}
