import {
  isFirebaseEnabled,
  getDb,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot
} from './firebase.js';

let unsubscribe = null;

export function subscribeLeaderboard(onData, topN = 25) {
  if (!isFirebaseEnabled()) {
    onData([]);
    return () => {};
  }
  const db = getDb();
  const q = query(
    collection(db, 'leaderboard'),
    orderBy('xp', 'desc'),
    limit(topN)
  );

  unsubscribe = onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d, i) => ({
        rank: i + 1,
        uid: d.id,
        ...d.data()
      }));
      onData(rows);
    },
    () => onData([])
  );

  return () => {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export function stopLeaderboard() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
}
