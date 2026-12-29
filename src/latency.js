'use strict';

// Engineering defaults. Latencies model a person's pace on comparable questions.
const MIN_MS = 500;
const MAX_MS = 90_000;
const WARMUP = 8;
const PROCESS = 0.05 ** 2;
const NOISE = 0.35 ** 2;
const SLOW_Z = 1.65;

function valid(ms) {
  return Number.isFinite(ms) && ms >= MIN_MS && ms <= MAX_MS;
}

// A blur, hidden page or interruption invalidates this entire observation.
// The next question starts a fresh measurement, without carrying paused time.
function createTimer(now = () => performance.now()) {
  let startAt = null;
  return {
    start() { startAt = now(); },
    invalidate() { startAt = null; },
    finish() {
      if (startAt === null) return null;
      const ms = now() - startAt;
      startAt = null;
      return valid(ms) ? ms : null;
    },
  };
}

function bucket(q) {
  const judge = q.type === 'judge' || (q.options.length === 2 &&
    /^(?:对错|错对|正确错误|错误正确|是否|否是|truefalse|falsetrue|√×|×√)$/iu.test(q.options.join('')));
  const kind = q.multiple ? 'multiple' : judge ? 'judge' : 'single';
  const n = Array.from([q.stem, ...q.options].join('').replace(/\s/g, '')).length;
  return kind + (n <= 50 ? '-short' : n <= 110 ? '-medium' : '-long');
}

function observe(models, q, elapsedMs, outcome) {
  const ignored = { slow: false, learned: false };
  if (outcome !== 'correct' || !valid(elapsedMs)) return ignored;
  const key = bucket(q);
  const y = Math.log(elapsedMs);
  const prior = models[key];
  if (!prior || !Number.isSafeInteger(prior.count) || prior.count < 1 ||
      !Number.isFinite(prior.mean) || !valid(Math.round(Math.exp(prior.mean))) ||
      !Number.isFinite(prior.variance) || prior.variance < 0 || prior.variance > NOISE) {
    models[key] = { count: 1, mean: y, variance: NOISE };
    return { slow: false, learned: true, key, predictedMs: null };
  }

  // Scalar random-walk Kalman filter in log milliseconds. Score against the
  // previous prediction before incorporating the current correct response.
  const predictedMs = Math.exp(prior.mean);
  const ready = prior.count >= WARMUP;
  const variance = prior.variance + PROCESS;
  const innovation = y - prior.mean;
  const sigma = Math.sqrt(variance + NOISE);
  if (ready && Math.abs(innovation) > Math.log(6)) return ignored;
  const slow = ready && innovation > SLOW_Z * sigma;
  const gain = variance / (variance + NOISE);
  const clipped = Math.max(-2 * sigma, Math.min(innovation, 2 * sigma));
  models[key] = {
    count: prior.count + 1,
    mean: prior.mean + gain * clipped,
    variance: (1 - gain) * variance,
  };
  return { slow, learned: true, key, predictedMs: Math.round(predictedMs) };
}

module.exports = { createTimer, observe };
