import {
  getDb,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  getDocs,
  runTransaction,
  serverTimestamp
} from './firebase.js';
import { isFirebaseEnabled } from './firebase.js';
import { getCurrentUser } from './auth.js';

let roomUnsub = null;
let currentRoomId = null;

export function getCurrentRoomId() {
  return currentRoomId;
}

export async function findMatch(mode, username, favoriteLanguage) {
  if (!isFirebaseEnabled()) {
    throw new Error('Firebase is not configured');
  }
  const user = getCurrentUser();
  if (!user) throw new Error('Not signed in');

  const db = getDb();
  const uid = user.uid;

  const waitingQ = query(
    collection(db, 'matchmaking'),
    where('status', '==', 'waiting'),
    where('mode', '==', mode),
    limit(8)
  );

  const snap = await getDocs(waitingQ);
  let joinedRoomId = null;

  for (const roomDoc of snap.docs) {
    const data = roomDoc.data();
    if (data.host === uid) continue;

    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'matchmaking', roomDoc.id);
        const fresh = await tx.get(ref);
        if (!fresh.exists()) return;
        const r = fresh.data();
        if (r.status !== 'waiting' || r.player2) return;
        tx.update(ref, {
          player2: uid,
          player2Name: username,
          status: 'ready',
          updatedAt: serverTimestamp()
        });
        joinedRoomId = roomDoc.id;
      });
      if (joinedRoomId) break;
    } catch {
      /* try next room */
    }
  }

  if (!joinedRoomId) {
    const ref = doc(collection(db, 'matchmaking'));
    joinedRoomId = ref.id;
    await setDoc(ref, {
      host: uid,
      hostName: username,
      player2: null,
      player2Name: null,
      status: 'waiting',
      mode,
      favoriteLanguage,
      matchId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  currentRoomId = joinedRoomId;
  listenToRoom(joinedRoomId, mode, favoriteLanguage);
  return joinedRoomId;
}

function listenToRoom(roomId, mode, favoriteLanguage) {
  stopListening();
  const db = getDb();
  const user = getCurrentUser();

  roomUnsub = onSnapshot(doc(db, 'matchmaking', roomId), async (snap) => {
    if (!snap.exists()) return;
    const room = snap.data();
    const uid = user.uid;

    if (room.status === 'ready' && room.matchId) {
      return;
    }

    if (room.status === 'ready' && !room.matchId) {
      const uiMod = await import('./ui.js');
      uiMod.setMatchmakingVisible(true, 'Rival found! Starting battle…');
      if (room.host === uid) {
        try {
          const { startMatchFromRoom } = await import('./game.js');
          await startMatchFromRoom(roomId, room, favoriteLanguage);
        } catch (e) {
          console.error('Start match failed', e);
        }
      }
      return;
    }

    if (room.status === 'matched' && room.matchId) {
      const { enterMatch } = await import('./game.js');
      const uiMod = await import('./ui.js');
      uiMod.setMatchmakingVisible(false);
      enterMatch(room.matchId);
      return;
    }

    if (room.status === 'waiting') {
      const uiMod = await import('./ui.js');
      const isHost = room.host === uid;
      uiMod.setMatchmakingVisible(
        true,
        isHost ? 'Waiting for a rival to join…' : 'Connecting to arena…'
      );
    }
  });
}

export function stopListening() {
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
}

export async function cancelMatchmaking() {
  const user = getCurrentUser();
  if (!user || !currentRoomId) {
    stopListening();
    currentRoomId = null;
    return;
  }

  const db = getDb();
  const ref = doc(db, 'matchmaking', currentRoomId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const r = snap.data();
    if (r.host === user.uid || r.player2 === user.uid) {
      await deleteDoc(ref).catch(() => {});
    }
  }
  stopListening();
  currentRoomId = null;
}

export async function cleanupRoom(roomId) {
  if (!roomId) return;
  const db = getDb();
  await deleteDoc(doc(db, 'matchmaking', roomId)).catch(() => {});
}
