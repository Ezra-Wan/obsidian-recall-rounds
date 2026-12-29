'use strict';

const DAY = 86_400_000;
const MAX_SPACED_WINS = 3;

// The day starts at the previous answer, not at midnight. Reviewing on demand
// is always allowed. Only bonus questions in a mixed round use this gate.
const afterDay = (entry, now) => Number.isFinite(entry.lastAt) && now - entry.lastAt >= DAY;
function spacedWins(entry) {
  return Number.isSafeInteger(entry.spacedWins)
    ? Math.max(0, Math.min(MAX_SPACED_WINS, entry.spacedWins)) : 0;
}

// A completed streak retires a question without erasing its error history.
function active(entry) {
  return !!entry && entry.errors > 0 && (entry.streak ?? 0) < (entry.goal ?? 3);
}

function record(stats, id, outcome, meta = {}) {
  if (!['correct', 'wrong', 'unknown'].includes(outcome)) {
    throw new RangeError('Unknown answer outcome');
  }
  const previous = Object.hasOwn(stats, id) ? stats[id] : null;
  const correct = outcome === 'correct';
  const goal = active(previous) || correct ? previous?.goal ?? 3 : 3;
  const next = {
    ...previous,
    lastAt: meta.nowMs ?? Date.now(),
    slow: meta.slow === true,
    attempts: (previous?.attempts ?? 0) + 1,
    errors: (previous?.errors ?? 0) + Number(!correct),
    streak: correct ? (previous?.streak ?? 0) + 1 : 0,
    goal: outcome === 'unknown' ? 4 : goal,
  };
  // The answer that clears the error book is not a delayed review. Further
  // quick attempts must not count towards the decay. A new miss resets it.
  if (correct && previous?.errors > 0 && !active(previous)) {
    next.spacedWins = Math.min(MAX_SPACED_WINS,
      spacedWins(previous) + Number(afterDay(previous, next.lastAt)));
  } else if (previous?.spacedWins != null) {
    delete next.spacedWins;
  }
  Object.defineProperty(stats, id, { value: next, enumerable: true, writable: true, configurable: true });
  return next;
}

function toggle(selected, index, multiple) {
  if (!multiple) return [index];
  return selected.includes(index)
    ? selected.filter(value => value !== index)
    : [...selected, index];
}

function isCorrect(selected, correct) {
  if (!selected.length || selected.length !== correct.length) return false;
  const answers = new Set(correct);
  return selected.every(index => answers.delete(index));
}

const cap = n => Math.max(2, Math.floor(n / 2));
const cooldown = n => Math.max(1, Math.min(16, Math.floor(n / 2)));
const gap = (n, rng, mix = false) => Math.min(cap(n),
  mix ? 12 + Math.floor(rng() * 7) : 8 + Math.floor(rng() * 5));

// Only the main cursor controls spacing between inserts. Every answer, including
// a review, advances the independent cooldown for each individual question.
function initSchedule(round, rng) {
  round.turns = round.done;
  round.lastInsert = round.extra ? round.done : 0;
  round.nextWrong = round.done + Math.min(round.untilReview ?? Infinity, gap(round.total, rng));
  if (round.mode === 'mix') round.nextMix = round.done + gap(round.total, rng, true);
  round.insertions = {};
  // Older saved rounds had only a short recent list and a countdown. Rebuild
  // the main-queue tail conservatively without moving the saved cursor.
  const tail = round.queue.slice(Math.max(0, round.done - cooldown(round.total)), round.done);
  round.recent = [...tail.filter(id => !round.recent?.includes(id)), ...(round.recent || [])]
    .slice(-cooldown(round.total));
  delete round.untilReview;
}

function createRound(ids, mode, stats = {}, rng = Math.random, reviewOrder = 'order') {
  let queue = [...new Set(ids)];
  const review = mode === 'wrong' || mode === 'history';
  if (mode === 'wrong') queue = queue.filter(id => active(stats[id]));
  if (mode === 'history') queue = queue.filter(id => stats[id]?.errors > 0);
  const order = mode === 'wrong' ? reviewOrder : mode;
  if (order === 'random' || order === 'mix') {
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  }
  const round = {
    mode, queue, done: 0, total: queue.length, current: queue[0] ?? null,
    extra: false, recent: [],
  };
  if (mode === 'wrong' && order !== 'order') round.reviewOrder = order;
  if (!review || round.reviewOrder === 'mix') initSchedule(round, rng);
  return round;
}

function weightedPick(ids, stats, rng, nowMs) {
  // Active errors retain their frequency weighting. Retired questions compete
  // with ordinary correct answers at 8:4:2:1, independent of lifetime errors.
  const weights = ids.map(id => {
    const entry = stats[id];
    const age = Number.isFinite(entry.lastAt) ? Math.max(0, nowMs - entry.lastAt) : 0;
    const base = active(entry) ? entry.errors :
      entry.errors > 0 ? 2 ** (MAX_SPACED_WINS - spacedWins(entry)) : 1;
    return base * (1 + Math.min(1, age / (7 * DAY)));
  });
  let draw = rng() * weights.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < ids.length; i++) {
    draw -= weights[i];
    if (draw < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

function chooseExtra(round, stats, rng, nowMs) {
  const {queue, done, total, recent} = round;
  if (total <= 2 || done - round.lastInsert < Math.min(6, cap(total))) return;
  const canMix = round.mode === 'mix' && done >= round.nextMix;
  const wrong = [], slow = [], past = [], ordinary = [];
  const previous = recent[recent.length - 1];
  for (let i = 0; i < total; i++) {
    // Leave enough room before the next scheduled encounter, even if the
    // question has appeared in another round, or as an earlier insert.
    if (i >= done && i - done < 16) continue;
    const id = queue[i];
    const entry = stats[id];
    if (!entry || id === previous || round.insertions['$' + id] >= 2) continue;
    const overnight = afterDay(entry, nowMs);
    if (!overnight && (round.turns < cooldown(total) || recent.includes(id))) continue;
    if (active(entry)) wrong.push(id);
    else if (round.mode !== 'wrong' && canMix && entry.streak > 0) {
      // A slow answer cannot bypass the quiet day after leaving the book.
      // Legacy entries with no date keep the normal in-round cooldown.
      if (entry.errors > 0 && Number.isFinite(entry.lastAt) && !overnight) continue;
      if (entry.slow) slow.push(id);
      else if (entry.errors > 0 && spacedWins(entry) < MAX_SPACED_WINS) past.push(id);
      else ordinary.push(id);
    }
  }
  // Keep an overdue slot pending if no one is eligible. This is important
  // for small sets, e.g. the first question becomes due after the third of four.
  let pool;
  const hasCorrect = slow.length || past.length || ordinary.length;
  // A sustained backlog may not starve the mixed-mode review queue.
  const reserve = hasCorrect && round.consecutiveWrong >= 3;
  if (!reserve && wrong.length && (done >= round.nextWrong || wrong.length >= 3)) {
    round.consecutiveWrong = (round.consecutiveWrong || 0) + 1;
    pool = wrong;
    round.nextWrong = done + gap(total, rng);
  } else if (hasCorrect) {
    pool = slow.length ? slow : past.length ? past.concat(ordinary) : ordinary;
    // A tiny deck should not guarantee an ordinary correct repeat every round.
    if (total < 15 && pool === ordinary && rng() >= total/15) {
      round.nextMix = total;
      return;
    }
    round.consecutiveWrong = 0;
    round.nextMix = done + gap(total, rng, true);
  } else return;

  round.current = weightedPick(pool, stats, rng, nowMs);
  round.lastInsert = done;
  round.extra = true;
}

// The main queue is immutable. An insert never moves its cursor.
function advance(round, stats = {}, rng = Math.random, nowMs = Date.now()) {
  if (round.current === null) return round;
  // Mixed review repeats only still-active errors from the filtered queue.
  const review = (round.mode === 'wrong' && round.reviewOrder !== 'mix') || round.mode === 'history';
  if (!review) {
    if (!Number.isInteger(round.turns)) initSchedule(round, rng);
    round.turns++;
    round.recent.push(round.current);
    if (round.recent.length > cooldown(round.total)) round.recent.shift();
  }
  if (round.extra) {
    const key = '$' + round.current;
    round.insertions[key] = (round.insertions[key] || 0) + 1;
    round.extra = false;
    round.current = round.queue[round.done] ?? null;
    return round;
  }
  round.done++;
  round.current = round.queue[round.done] ?? null;
  if (!review && round.current !== null) chooseExtra(round, stats, rng, nowMs);
  return round;
}

module.exports = { createRound, advance, record, toggle, isCorrect, active };
