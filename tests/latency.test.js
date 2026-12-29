'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTimer, observe } = require('../src/latency');
const q = { stem: '哪个是质数？', options: ['3', '4', '6', '8'], multiple: false, correct: [0] };

function warm() {
  const models = {};
  for (let i = 0; i < 8; i++) observe(models, q, 4000, 'correct');
  return models;
}

test('计时只结算一次，切屏作废，下题重新计时', () => {
  let t = 0;
  const timer = createTimer(() => t);
  assert.equal(timer.finish(), null);
  timer.start(); t += 820; timer.invalidate(); t += 5000;
  assert.equal(timer.finish(), null);
  timer.start(); t += 3500;
  assert.equal(timer.finish(), 3500);
  assert.equal(timer.finish(), null);
  for (const ms of [499, 90001, -1]) {
    timer.start(); t += ms;
    assert.equal(timer.finish(), null);
  }
});

test('同组已有八个有效样本后才标慢，先预测再更新，存档可恢复', () => {
  const models = {};
  for (let i = 0; i < 7; i++) observe(models, q, 4000, 'correct');
  assert.equal(observe(models, q, 9000, 'correct').slow, false);
  const saved = JSON.parse(JSON.stringify(warm()));
  const result = observe(saved, q, 8000, 'correct');
  assert.equal(result.predictedMs, 4000);
  assert.equal(result.slow, true);
  assert.equal(saved[result.key].count, 9);
  const next = observe(saved, q, 4300, 'correct');
  assert.ok(next.predictedMs > 4000 && next.predictedMs < 8000);
  assert.equal(next.slow, false);
});

test('对错、时间、题型和阅读量独立，答题历史不被时间改写', () => {
  const models = warm();
  const original = structuredClone(q);
  const baseline = JSON.stringify(models);
  for (const outcome of ['wrong', 'unknown']) {
    assert.equal(observe(models, q, 9000, outcome).learned, false);
  }
  for (const ms of [null, undefined, NaN, Infinity, 499, 90001, 30000, 510]) {
    const result = observe(models, q, ms, 'correct');
    assert.equal(result.learned || result.slow, false);
  }
  assert.equal(JSON.stringify(models), baseline);
  for (const other of [
    {...q, multiple: true}, {...q, options: ['对','错']},
    {...q, stem:'题'.repeat(65)}, {...q, options:['很长的选项'.repeat(25),'4']},
  ]) {
    assert.equal(observe(models, other, 9000, 'correct').slow, false);
  }
  assert.equal(Object.keys(models).length, 5);
  assert.deepEqual(q, original);
});

test('过快与过慢边界一致，旧存档数值异常时重建当前分组', () => {
  const models = {};
  const first = observe(models, q, 500, 'correct');
  assert.equal(first.learned, true);
  models[first.key].variance = -1;
  const next = observe(models, q, 90000, 'correct');
  assert.equal(next.learned, true);
  assert.equal(next.predictedMs, null);
  assert.equal(models[first.key].count, 1);
});