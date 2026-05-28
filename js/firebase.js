import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  serverTimestamp,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  runTransaction,
  addDoc
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

let app = null;
let auth = null;
let db = null;
let firebaseEnabled = false;

function isValidConfig(config) {
  return (
    config &&
    config.apiKey &&
    !String(config.apiKey).includes('YOUR_') &&
    config.projectId &&
    !String(config.projectId).includes('YOUR_')
  );
}

/** Load config module; returns null if missing or invalid (warn only). */
export async function loadFirebaseConfig() {
  try {
    const mod = await import('../firebase-config.js');
    const config = mod.firebaseConfig;
    if (!isValidConfig(config)) {
      console.warn(
        '[LinguaWar] firebase-config.js found but not configured. Replace YOUR_* placeholders for online play.'
      );
      return null;
    }
    return config;
  } catch (err) {
    console.warn(
      '[LinguaWar] firebase-config.js missing or failed to load. Offline mode — UI still works.',
      err?.message || err
    );
    return null;
  }
}

/** Initialize Firebase. Returns true if ready, false if offline mode. Never throws. */
export async function initFirebase() {
  const config = await loadFirebaseConfig();
  if (!config) {
    firebaseEnabled = false;
    return false;
  }
  try {
    app = initializeApp(config);
    auth = getAuth(app);
    db = getFirestore(app);
    firebaseEnabled = true;
    return true;
  } catch (err) {
    console.warn('[LinguaWar] Firebase init failed. Offline mode.', err);
    firebaseEnabled = false;
    app = null;
    auth = null;
    db = null;
    return false;
  }
}

export function isFirebaseEnabled() {
  return firebaseEnabled;
}

export function getAuthInstance() {
  if (!firebaseEnabled || !auth) {
    throw new Error('Firebase is not available');
  }
  return auth;
}

export function getDb() {
  if (!firebaseEnabled || !db) {
    throw new Error('Firebase is not available');
  }
  return db;
}

export {
  serverTimestamp,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  runTransaction,
  addDoc
};
