import { getRankFromXp, xpProgress, getPlayerProfile, applyMatchResult } from './auth.js';

const LANG_LABELS = {
  spanish: '🇪🇸 ES',
  japanese: '🇯🇵 JP',
  persian: '🇮🇷 FA',
  hindi: '🇮🇳 HI',
  english: '🇬🇧 EN'
};

let selectedMode = null;
let toastTimer = null;

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach((el) => {
    el.classList.toggle('screen-active', el.id === `screen-${id}`);
  });
}

export function hideLoading() {
  const el = document.getElementById('app-loading');
  if (!el) return;
  el.classList.add('hidden');
  el.setAttribute('aria-hidden', 'true');
}

export function showLoading() {
  const el = document.getElementById('app-loading');
  if (!el) return;
  el.classList.remove('hidden');
  el.setAttribute('aria-hidden', 'false');
}

export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

export function getSelectedMode() {
  return selectedMode;
}

export function setSelectedMode(mode) {
  selectedMode = mode;
  document.querySelectorAll('.mode-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.mode === mode);
  });
  const btn = document.getElementById('btn-find-match');
  const hint = document.getElementById('match-hint');
  if (btn) btn.disabled = !mode;
  if (hint) hint.textContent = mode ? `Ready: ${mode}` : 'Select a battle mode above';
}

export function renderProfile(profile) {
  if (!profile) return;
  document.getElementById('profile-username').textContent = profile.username;
  document.getElementById('profile-rank').textContent = getRankFromXp(profile.xp);
  document.getElementById('profile-xp').textContent = profile.xp ?? 0;
  document.getElementById('profile-wins').textContent = profile.wins ?? 0;
  document.getElementById('profile-losses').textContent = profile.losses ?? 0;
  document.getElementById('profile-lang').textContent =
    LANG_LABELS[profile.favoriteLanguage] || profile.favoriteLanguage;
  document.getElementById('xp-bar').style.width = `${xpProgress(profile.xp)}%`;
}

export function renderLeaderboard(rows, myUid) {
  const list = document.getElementById('leaderboard-list');
  const empty = document.getElementById('lb-empty');
  if (!list) return;

  list.innerHTML = '';
  if (!rows.length) {
    empty?.classList.remove('hidden');
    return;
  }
  empty?.classList.add('hidden');

  rows.forEach((row) => {
    const li = document.createElement('li');
    if (row.uid === myUid) li.classList.add('you');
    li.innerHTML = `
      <span class="lb-rank">#${row.rank}</span>
      <span class="lb-name">${escapeHtml(row.username || 'Warrior')}</span>
      <span class="lb-xp">${row.xp ?? 0} XP</span>
    `;
    list.appendChild(li);
  });
}

export function setMatchmakingVisible(show, status = '') {
  const overlay = document.getElementById('overlay-matchmaking');
  const statusEl = document.getElementById('matchmaking-status');
  overlay?.classList.toggle('hidden', !show);
  if (statusEl && status) statusEl.textContent = status;
}

export function updateGameHeader(modeLabel, round, maxRounds) {
  document.getElementById('game-mode-label').textContent = modeLabel;
  document.getElementById('round-pill').textContent = `Round ${round}/${maxRounds}`;
}

export function updateScores(youName, youScore, oppName, oppScore) {
  document.getElementById('game-you-name').textContent = youName || 'You';
  document.getElementById('game-you-score').textContent = youScore ?? 0;
  document.getElementById('game-opp-name').textContent = oppName || 'Rival';
  document.getElementById('game-opp-score').textContent = oppScore ?? 0;
}

export function renderQuestion(q, mode) {
  if (!q) return;
  const label = document.getElementById('question-label');
  const text = document.getElementById('question-text');
  const mcq = document.getElementById('answer-mcq');
  const typing = document.getElementById('answer-typing');
  const feedback = document.getElementById('round-feedback');

  label.textContent = q.label || 'Question';
  text.textContent = q.prompt || '—';
  feedback?.classList.add('hidden');

  if (q.type === 'typing') {
    mcq.classList.add('hidden');
    typing.classList.remove('hidden');
    const input = document.getElementById('typing-input');
    if (input) {
      input.value = '';
      input.disabled = false;
    }
  } else {
    typing.classList.add('hidden');
    mcq.classList.remove('hidden');
    mcq.innerHTML = '';
    (q.options || []).forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'answer-btn';
      btn.textContent = opt;
      btn.dataset.index = String(i);
      btn.addEventListener('click', () => {
        import('./game.js').then((g) => g.handleMcqSelect(i));
      });
      mcq.appendChild(btn);
    });
  }
}

export function setAnswerLocked(locked) {
  document.querySelectorAll('.answer-btn').forEach((btn) => {
    btn.disabled = locked;
  });
  const input = document.getElementById('typing-input');
  if (input) input.disabled = locked;
}

export function showRoundFeedback(msg) {
  const el = document.getElementById('round-feedback');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
}

export function updateTimer(secondsLeft, total) {
  const text = document.getElementById('timer-text');
  const fill = document.getElementById('timer-fill');
  const s = Math.ceil(secondsLeft);
  if (text) text.textContent = String(s);
  if (fill) {
    const pct = Math.max(0, (secondsLeft / total) * 100);
    fill.setAttribute('stroke-dasharray', `${pct}, 100`);
  }
}

export async function showResults(match, myUid) {
  const oppId = match.playerIds.find((id) => id !== myUid);
  const me = match.players[myUid] || {};
  const opp = match.players[oppId] || {};
  const won = match.winner === myUid;
  const draw = !match.winner;

  let xpGain = won ? 50 : draw ? 20 : 15;
  if (won && (me.score || 0) > (opp.score || 0) + 20) xpGain += 10;

  await applyMatchResult(won, xpGain);

  showScreen('results');
  document.getElementById('results-icon').textContent = won ? '🏆' : draw ? '🤝' : '⚔️';
  document.getElementById('results-title').textContent = won ? 'Victory!' : draw ? 'Draw!' : 'Defeat';
  document.getElementById('results-sub').textContent = won
    ? 'You conquered your rival.'
    : draw
      ? 'Evenly matched warriors.'
      : 'Train harder — victory awaits.';
  document.getElementById('results-you').textContent = me.score ?? 0;
  document.getElementById('results-opp').textContent = opp.score ?? 0;
  document.getElementById('results-xp').textContent = `+${xpGain} XP`;

  const profile = getPlayerProfile();
  if (profile) renderProfile(profile);
}

export function openHowToPlay() {
  document.getElementById('modal-howto')?.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

export function closeHowToPlay() {
  document.getElementById('modal-howto')?.classList.add('hidden');
  document.body.style.overflow = '';
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

export function updateOnlineCount(count) {
  const el = document.getElementById('stat-online');
  if (el) el.textContent = String(count);
}
