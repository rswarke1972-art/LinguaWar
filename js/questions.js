let bank = null;

export async function loadQuestions() {
  if (bank) return bank;
  const res = await fetch('questions.json');
  if (!res.ok) throw new Error('Failed to load questions.json');
  bank = await res.json();
  return bank;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickVocabRound(lang, usedIds = new Set()) {
  const pool = bank.vocabulary[lang] || bank.vocabulary.english;
  const available = pool.filter((_, i) => !usedIds.has(`v-${lang}-${i}`));
  const list = available.length ? available : pool;
  const item = list[Math.floor(Math.random() * list.length)];
  const idx = pool.indexOf(item);
  return {
    id: `v-${lang}-${idx}`,
    type: 'mcq',
    label: `${langFlag(lang)} Word`,
    prompt: item.prompt,
    options: item.options,
    correct: item.correct
  };
}

export function pickTranslationRound(lang, usedIds = new Set()) {
  const pool = bank.translation[lang] || bank.translation.english;
  const available = pool.filter((_, i) => !usedIds.has(`t-${lang}-${i}`));
  const list = available.length ? available : pool;
  const item = list[Math.floor(Math.random() * list.length)];
  const idx = pool.indexOf(item);
  return {
    id: `t-${lang}-${idx}`,
    type: 'typing',
    label: 'Translate',
    prompt: item.prompt,
    answers: item.answers
  };
}

export function pickTriviaRound(usedIds = new Set()) {
  const pool = bank.trivia;
  const available = pool.filter((_, i) => !usedIds.has(`tr-${i}`));
  const list = available.length ? available : pool;
  const item = list[Math.floor(Math.random() * list.length)];
  const idx = pool.indexOf(item);
  return {
    id: `tr-${idx}`,
    type: 'mcq',
    label: 'Cultural Trivia',
    prompt: item.question,
    options: item.options,
    correct: item.correct
  };
}

export function pickSurvivalRound(usedIds = new Set()) {
  const pool = bank.survival.mixed;
  const available = pool.filter((_, i) => !usedIds.has(`s-${i}`));
  const list = available.length ? available : pool;
  const item = list[Math.floor(Math.random() * list.length)];
  const idx = pool.indexOf(item);
  if (item.type === 'trivia') {
    return {
      id: `s-${idx}`,
      type: 'mcq',
      label: 'Survival',
      prompt: item.prompt,
      options: item.options,
      correct: item.correct
    };
  }
  return {
    id: `s-${idx}`,
    type: 'mcq',
    label: 'Survival',
    prompt: item.prompt,
    options: item.options,
    correct: item.correct
  };
}

export function buildRoundDeck(mode, lang, maxRounds) {
  const used = new Set();
  const rounds = [];
  for (let i = 0; i < maxRounds; i++) {
    let q;
    if (mode === 'vocabulary') q = pickVocabRound(lang, used);
    else if (mode === 'translation') q = pickTranslationRound(lang, used);
    else if (mode === 'trivia') q = pickTriviaRound(used);
    else q = pickSurvivalRound(used);
    used.add(q.id);
    rounds.push(q);
  }
  return rounds;
}

function langFlag(lang) {
  const flags = { spanish: '🇪🇸', japanese: '🇯🇵', persian: '🇮🇷', hindi: '🇮🇳', english: '🇬🇧' };
  return flags[lang] || '🌍';
}

export function normalizeAnswer(text) {
  return (text || '')
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:'"]/g, '')
    .replace(/\s+/g, ' ');
}

export function checkTranslation(userAnswer, accepted) {
  const n = normalizeAnswer(userAnswer);
  return accepted.some((a) => normalizeAnswer(a) === n);
}
