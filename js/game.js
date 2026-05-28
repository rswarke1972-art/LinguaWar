import {
  getDb,
  collection,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  onSnapshot,
  serverTimestamp
} from './firebase.js';
import { getCurrentUser } from './auth.js';
import { buildRoundDeck, checkTranslation } from './questions.js';
import { cleanupRoom, getCurrentRoomId, stopListening } from './matchmaking.js';
import * as ui from './ui.js';

const ROUND_TIME = 15;
const MAX_ROUNDS = { vocabulary: 5, translation: 3, trivia: 5, survival: 10 };
const MODE_LABELS = {
  vocabulary: '⚔️ Vocabulary Duel',
  translation: '🧠 Translation Race',
  trivia: '🌍 Cultural Trivia',
  survival: '🔥 Survival Mode'
};

let matchUnsub = null;
let currentMatchId = null;
let localTimer = null;
let answeredThisRound = false;
let lastMatch = null;

export function getCurrentMatchId() {
  return currentMatchId;
}

export async function startMatchFromRoom(roomId, room, favoriteLanguage) {
  const user = getCurrentUser();
  if (!user || room.host !== user.uid) return;

  const db = getDb();
  const matchRef = doc(collection(db, 'matches'));
  const matchId = matchRef.id;

  const p1 = room.host;
  const p2 = room.player2;
  const mode = room.mode;
  const lang = room.favoriteLanguage || favoriteLanguage || 'english';
  const maxRounds = mode === 'survival' ? MAX_ROUNDS.survival : (MAX_ROUNDS[mode] || 5);
  const deck = buildRoundDeck(mode, lang, maxRounds);

  const players = {};
  players[p1] = {
    username: room.hostName || 'Host',
    score: 0,
    alive: true,
    answered: false
  };
  players[p2] = {
    username: room.player2Name || 'Rival',
    score: 0,
    alive: true,
    answered: false
  };

  await setDoc(matchRef, {
    playerIds: [p1, p2],
    players,
    mode,
    language: lang,
    round: 1,
    maxRounds,
    roundDeck: deck,
    currentQuestion: deck[0],
    gameState: 'playing',
    roundStartTime: Date.now(),
    roundAnswers: {},
    winner: null,
    hostUid: p1,
    roomId,
    createdAt: serverTimestamp()
  });

  await updateDoc(doc(db, 'matchmaking', roomId), {
    status: 'matched',
    matchId,
    updatedAt: serverTimestamp()
  });

  enterMatch(matchId);
  ui.setMatchmakingVisible(false);
}

export function enterMatch(matchId) {
  if (currentMatchId === matchId && matchUnsub) return;
  currentMatchId = matchId;
  subscribeToMatch(matchId);
}

function subscribeToMatch(matchId) {
  if (matchUnsub) matchUnsub();
  const db = getDb();
  const user = getCurrentUser();

  matchUnsub = onSnapshot(doc(db, 'matches', matchId), (snap) => {
    if (!snap.exists()) return;
    const match = { id: snap.id, ...snap.data() };
    lastMatch = match;

    if (!match.playerIds?.includes(user.uid)) return;

    ui.showScreen('game');
    renderMatchState(match);

    if (match.gameState === 'finished') {
      clearLocalTimer();
      ui.showResults(match, user.uid);
      cleanupAfterMatch(match);
    }
  });
}

function renderMatchState(match) {
  const user = getCurrentUser();
  const uid = user.uid;
  const oppId = match.playerIds.find((id) => id !== uid);
  const me = match.players[uid] || {};
  const opp = match.players[oppId] || {};

  ui.updateGameHeader(MODE_LABELS[match.mode] || 'Battle', match.round, match.maxRounds);
  ui.updateScores(me.username, me.score, opp.username, opp.score);
  ui.renderQuestion(match.currentQuestion, match.mode);

  const survivalEl = document.getElementById('survival-status');
  if (match.mode === 'survival') {
    survivalEl.classList.remove('hidden');
    const dead = Object.entries(match.players)
      .filter(([, p]) => !p.alive)
      .map(([, p]) => p.username);
    survivalEl.textContent = dead.length
      ? `Eliminated: ${dead.join(', ')}`
      : 'Wrong answer = elimination';
  } else {
    survivalEl.classList.add('hidden');
  }

  answeredThisRound = !!match.roundAnswers?.[uid];
  ui.setAnswerLocked(answeredThisRound || match.gameState !== 'playing');

  if (match.gameState === 'round_end') {
    showRoundFeedback(match, uid, oppId);
  }

  startRoundTimer(match);

  const isHost = match.hostUid === uid;
  if (isHost && match.gameState === 'playing') {
    tryAdvanceRound(match);
  }
}

function showRoundFeedback(match, uid, oppId) {
  const myAns = match.roundAnswers?.[uid];
  const oppAns = match.roundAnswers?.[oppId];
  let msg = '';
  if (myAns?.correct) msg = `+${myAns.points || 10} points!`;
  else if (myAns) msg = myAns.skipped ? 'Time up!' : 'Incorrect';
  else msg = 'Waiting…';
  if (oppAns?.correct) msg += ` · Rival scored`;
  ui.showRoundFeedback(msg);
}

function startRoundTimer(match) {
  if (match.gameState !== 'playing') {
    clearLocalTimer();
    return;
  }
  const start = match.roundStartTime || Date.now();
  const elapsed = (Date.now() - start) / 1000;
  const left = Math.max(0, ROUND_TIME - elapsed);

  clearLocalTimer();
  ui.updateTimer(left, ROUND_TIME);

  localTimer = setInterval(() => {
    const e = (Date.now() - start) / 1000;
    const remaining = Math.max(0, ROUND_TIME - e);
    ui.updateTimer(remaining, ROUND_TIME);
    if (remaining <= 0) {
      clearLocalTimer();
      onLocalTimeout(match);
    }
  }, 200);
}

function clearLocalTimer() {
  if (localTimer) {
    clearInterval(localTimer);
    localTimer = null;
  }
}

async function onLocalTimeout(match) {
  const user = getCurrentUser();
  if (!user || answeredThisRound) return;
  if (match.gameState !== 'playing') return;
  if (match.roundAnswers?.[user.uid]) return;
  await submitAnswer(match, null, true);
}

export async function submitAnswer(matchOrNull, answer, skipped = false) {
  const user = getCurrentUser();
  if (!user || !currentMatchId) return;

  const db = getDb();
  const ref = doc(db, 'matches', currentMatchId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const match = snap.data();

  if (match.gameState !== 'playing') return;
  if (match.roundAnswers?.[user.uid]) return;

  const q = match.currentQuestion;
  let correct = false;
  let points = 0;

  if (!skipped && q) {
    if (q.type === 'typing') {
      correct = checkTranslation(answer, q.answers || []);
    } else {
      const idx = typeof answer === 'number' ? answer : parseInt(answer, 10);
      correct = idx === q.correct;
    }
  }

  const start = match.roundStartTime || Date.now();
  const timeTaken = (Date.now() - start) / 1000;
  const speedBonus = correct ? Math.max(0, Math.floor(5 - timeTaken)) : 0;

  if (correct) {
    points = 10 + speedBonus;
  } else if (!skipped) {
    points = match.mode === 'survival' ? 0 : -2;
  }

  const answerEntry = {
    answer: skipped ? null : answer,
    correct,
    points,
    skipped: !!skipped,
    timeTaken
  };

  const updates = {};
  updates[`roundAnswers.${user.uid}`] = answerEntry;

  const me = { ...match.players[user.uid] };
  me.score = (me.score || 0) + Math.max(0, points);
  if (match.mode === 'survival' && !correct && !skipped) {
    me.alive = false;
  } else if (match.mode === 'survival' && !correct && skipped) {
    me.alive = false;
  }
  me.answered = true;
  updates[`players.${user.uid}`] = me;

  await updateDoc(ref, updates);
  answeredThisRound = true;
  ui.setAnswerLocked(true);
}

async function tryAdvanceRound(match) {
  const ids = match.playerIds || [];
  const answers = match.roundAnswers || {};
  const allAnswered = ids.every((id) => answers[id]);
  const start = match.roundStartTime || 0;
  const timedOut = Date.now() - start > ROUND_TIME * 1000 + 500;

  if (!allAnswered && !timedOut) return;

  const db = getDb();
  const ref = doc(db, 'matches', currentMatchId);

  const freshSnap = await getDoc(ref);
  if (!freshSnap.exists()) return;
  const fresh = freshSnap.data();
  if (fresh.gameState !== 'playing') return;

  try {
    await updateDoc(ref, { gameState: 'resolving' });
  } catch {
    return;
  }

  setTimeout(async () => {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const m = snap.data();
    if (m.gameState !== 'resolving') return;

    let winner = null;
    const players = { ...m.players };

    if (m.mode === 'survival') {
      const alive = m.playerIds.filter((id) => players[id]?.alive !== false);
      if (alive.length <= 1) {
        winner = alive[0] || null;
        await finishMatch(ref, m, players, winner);
        return;
      }
    }

    const nextRound = m.round + 1;
    if (nextRound > m.maxRounds) {
      let best = -Infinity;
      m.playerIds.forEach((id) => {
        const s = players[id]?.score ?? 0;
        if (s > best) {
          best = s;
          winner = id;
        }
      });
      const top = m.playerIds.filter((id) => (players[id]?.score ?? 0) === best);
      if (top.length > 1) winner = null;
      await finishMatch(ref, m, players, winner);
      return;
    }

    const deck = m.roundDeck || [];
    const nextQ = deck[nextRound - 1] || deck[deck.length - 1];
    const resetPlayers = {};
    m.playerIds.forEach((id) => {
      resetPlayers[id] = {
        ...players[id],
        answered: false
      };
    });

    await updateDoc(ref, {
      round: nextRound,
      currentQuestion: nextQ,
      roundStartTime: Date.now(),
      roundAnswers: {},
      players: resetPlayers,
      gameState: 'playing'
    });
  }, 1200);
}

async function finishMatch(ref, match, players, winner) {
  await updateDoc(ref, {
    players,
    gameState: 'finished',
    winner,
    finishedAt: serverTimestamp()
  });
}

async function cleanupAfterMatch(match) {
  clearLocalTimer();
  if (match.roomId) {
    await cleanupRoom(match.roomId);
  }
  stopListening();
}

export function leaveMatch() {
  clearLocalTimer();
  if (matchUnsub) {
    matchUnsub();
    matchUnsub = null;
  }
  currentMatchId = null;
  lastMatch = null;
  answeredThisRound = false;
}

export function handleMcqSelect(index) {
  if (!lastMatch || answeredThisRound) return;
  submitAnswer(lastMatch, index);
}

export function handleTypingSubmit(text) {
  if (!lastMatch || answeredThisRound) return;
  submitAnswer(lastMatch, text);
}
