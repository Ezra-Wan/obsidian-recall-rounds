'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRound, advance, record, toggle, isCorrect, active } = require('../src/engine');
const ids = Array.from({ length: 60 }, (_, i) => 'q' + i);
const low = () => 0;
const high = () => 0.999999;
const repeat = (n, action) => { for (let i = 0; i < n; i++) action(); };

test('单选可以改选，多选再次按键取消，原数组不受影响', () => {
  const original = [1];
  assert.deepEqual(toggle(original, 1, false), [1]);
  assert.deepEqual(toggle(original, 2, false), [2]);
  assert.deepEqual(toggle(toggle(original, 0, true), 1, true), [0]);
  assert.deepEqual(toggle(original, 1, true), []);
  assert.deepEqual(original, [1]);
});

test('多选忽略顺序，漏选、错选、重复和空答均不算对', () => {
  assert.equal(isCorrect([2, 1], [1, 2]), true);
  for (const bad of [[1], [1, 3], [1, 1], [1, 2, 3], []]) {
    assert.equal(isCorrect(bad, [1, 2]), false);
  }
  assert.equal(isCorrect([], []), false);
});

test('错题只计算连续答对，毕业后保留历史，再答错重新训练', () => {
  const stats = {};
  const answer = result => record(stats, 'a', result);
  answer('correct');
  assert.equal(active(stats.a), false);
  answer('wrong');
  repeat(2, () => answer('correct'));
  assert.equal(active(stats.a), true);
  answer('wrong');
  assert.equal(stats.a.streak, 0);
  repeat(3, () => answer('correct'));
  assert.equal(active(stats.a), false);
  assert.equal(stats.a.errors, 2);
  assert.equal(stats.a.attempts, 8);
  answer('wrong');
  assert.equal(active(stats.a), true);
  assert.equal(stats.a.errors, 3);
  assert.equal(active(undefined), false);
});

test('不知道需四次，期间再次答错不会降低门槛，毕业后新错重新按三次', () => {
  const stats = {};
  const answer = result => record(stats, 'a', result);
  answer('unknown');
  assert.equal(active(stats.a), true);
  answer('correct');
  answer('wrong');
  repeat(3, () => answer('correct'));
  assert.equal(active(stats.a), true);
  answer('correct');
  assert.equal(active(stats.a), false);
  answer('wrong');
  repeat(3, () => answer('correct'));
  assert.equal(active(stats.a), false);
  assert.throws(() => answer('invalid'), RangeError);
  assert.equal(stats.a.attempts, 11);
});

test('空库直接结束，顺序去重，随机主队列无遗漏', () => {
  for (const mode of ['order', 'random', 'mix', 'wrong', 'history']) {
    const empty = createRound([], mode, {}, low);
    assert.equal(advance(empty).current, null);
    assert.equal(empty.done, 0);
  }
  const input = [...ids, ids[0]];
  assert.deepEqual(createRound(input, 'order').queue, ids);
  const shuffled = createRound(input, 'random', {}, low);
  assert.notDeepEqual(shuffled.queue, ids);
  assert.deepEqual(new Set(shuffled.queue), new Set(ids));
  assert.deepEqual(input, [...ids, ids[0]]);
});

test('错题和历史各刷一轮，已毕业的题仅在历史出现', () => {
  const stats = {};
  for (const id of ids) record(stats, id, 'wrong');
  repeat(3, () => record(stats, ids[0], 'correct'));
  record(stats, 'clean', 'correct');
  for (const mode of ['wrong', 'history']) {
    const round = createRound([...ids, 'clean', 'new'], mode, stats, low);
    const seen = [];
    while (round.current !== null && seen.length <= ids.length) {
      seen.push(round.current);
      assert.equal(round.extra, false);
      advance(round, stats, low);
    }
    assert.deepEqual(seen, mode === 'wrong' ? ids.slice(1) : ids);
    assert.equal(round.done, round.total);
  }
});

const day = 86_400_000;
const now = 10 * day;
const answer = (round, stats, result = 'correct', rng = low, nowMs = now) => {
  record(stats, round.current, result, {nowMs});
  return advance(round, stats, rng, nowMs);
};

test('慢答正确只记本次状态，下次正常答对撤销，时间戳随作答更新', () => {
  const stats = {};
  record(stats, 'a', 'correct', {slow:true, nowMs:0});
  assert.equal(stats.a.lastAt, 0);
  assert.equal(stats.a.slow, true);
  assert.equal(active(stats.a), false);
  assert.equal(stats.a.errors, 0);
  record(stats, 'a', 'correct', {nowMs:125});
  assert.equal(stats.a.slow, false);
  assert.equal(stats.a.lastAt, 125);
  assert.equal(stats.a.streak, 2);
});

test('跨天的远期错题在主线满 8 到 12 题时穿插，恢复存档后继续主线', () => {
  for (const [rng, count] of [[low, 8], [high, 12]]) {
    const stats = {};
    record(stats, 'q40', 'wrong', {nowMs:now-day});
    const round = createRound(ids, 'order', stats, rng);
    repeat(count, () => {
      assert.equal(round.extra, false);
      answer(round, stats, 'correct', rng);
    });
    assert.equal(round.current, 'q40');
    assert.equal(round.extra, true);
    assert.equal(round.done, count);
    const resumed = JSON.parse(JSON.stringify(round));
    answer(resumed, stats);
    assert.equal(resumed.current, ids[count]);
    assert.equal(resumed.done, count);
    assert.equal(resumed.extra, false);
  }
});

test('同日新错要间隔 16 次其他作答，跨日可提前但仍受全局门槛限制', () => {
  for (const [delay, count] of [[day-1, 17], [day, 8]]) {
    const stats = {};
    const round = createRound(ids, 'order', stats, low);
    answer(round, stats, 'wrong');
    repeat(count-1, () => {
      assert.equal(round.extra, false);
      answer(round, stats, 'correct', low, now+delay);
    });
    assert.equal(round.extra, true);
    assert.equal(round.current, 'q0');
  }
});

test('上一轮未满一天的错题在本轮满 16 次作答后也可穿插，近期主线题不抢跑', () => {
  const stats = {};
  record(stats, 'q22', 'wrong', {nowMs:0});
  record(stats, 'q32', 'wrong', {nowMs:now-1});
  const round = createRound(ids, 'order', stats, low);
  repeat(16, () => {
    assert.equal(round.extra, false);
    answer(round, stats);
  });
  assert.equal(round.current, 'q32');
  assert.equal(round.extra, true);
});

test('至少三道已到期错题才收紧为 6 道主线', () => {
  for (const n of [2,3]) {
    const stats = {};
    repeat(n, () => record(stats, ids[40+Object.keys(stats).length], 'wrong', {nowMs:0}));
    const round = createRound(ids, 'order', stats, high);
    repeat(6, () => answer(round, stats));
    assert.equal(round.extra, n===3);
  }
});

test('按累计错误比率加权，同等错误时久未复习者更易被抽到', () => {
  for (const [age, draw, expected] of [[1,0.249,'q40'],[1,0.25,'q41'],[7,0.3,'q40']]) {
    const stats = {};
    record(stats, 'q40', 'wrong', {nowMs:now-age*day});
    repeat(3, () => record(stats, 'q41', 'wrong', {nowMs:now-day}));
    const round = createRound(ids, 'order', stats, low);
    repeat(8, () => answer(round, stats, 'correct', () => draw));
    assert.equal(round.current, expected);
  }
});

test('正确题仅在混合模式回流，12 与 18 道都是可达的间隔', () => {
  for (const [rng, count] of [[low,12],[high,18]]) {
    for (const mode of ['order','random','mix']) {
      const stats = {};
      const round = createRound(ids, mode, stats, rng);
      const far = round.queue[45];
      record(stats, far, 'correct', {slow:true, nowMs:0});
      repeat(count, () => {
        assert.equal(round.extra, false);
        answer(round, stats, 'correct', rng);
      });
      assert.equal(round.extra, mode === 'mix');
      if (mode==='mix') assert.equal(round.current, far);
    }
  }
});

test('同一插题位优先错题、慢答、已毕业的旧错、普通旧题', () => {
  for (const tier of [0,1,2,3]) {
    const stats = {};
    const round = createRound(ids, 'mix', stats, low);
    const [wrong, slow, past, normal] = round.queue.slice(40);
    record(stats, normal, 'correct', {nowMs:0});
    if (tier<=2) {
      record(stats, past, 'wrong', {nowMs:0});
      repeat(3, () => record(stats, past, 'correct', {nowMs:0}));
    }
    if (tier<=1) record(stats, slow, 'correct', {slow:true, nowMs:0});
    repeat(11, () => answer(round, stats));
    if (tier===0) record(stats, wrong, 'wrong', {nowMs:0});
    answer(round, stats);
    assert.equal(round.extra, true);
    assert.equal(round.current, [wrong,slow,past,normal][tier]);
  }
});

test('小题库缩短全局和同题间隔，1–2 题无插题，4 题第 3 道后可回流', () => {
  for (const n of [1,2,4,10]) {
    for (const mode of ['order','random','mix']) {
      const stats = {};
      const round = createRound(ids.slice(0,n), mode, stats, high);
      const first = round.current;
      const slots = [];
      let steps = 0;
      while (round.current !== null) {
        assert.ok(++steps <= n*2);
        if (round.extra) {
          slots.push(round.done);
          assert.equal(round.current, first);
        }
        answer(round, stats, mode === 'mix' ? 'correct' : 'wrong', low);
      }
      assert.deepEqual(slots, n<=2 ? [] : [n/2+1]);
      assert.equal(round.done,n);
    }
  }
});

test('360 道混合练习不连插、每题至多回流两次、每轮一定结束且主线不丢题', () => {
  const many = Array.from({length:360}, (_,i) => 'item'+i);
  for (const outcome of ['correct','wrong','unknown']) {
    const stats = {};
    const round = createRound(many, 'mix', stats, low);
    const main = [], last = new Map(), counts = new Map();
    let step = 0, prev = 0;
    while (round.current !== null) {
      assert.ok(++step <= many.length*2);
      const id = round.current;
      if (round.extra) {
        assert.ok(step-last.get(id)-1>=16);
        assert.ok(round.done-prev >= (outcome === 'correct' ? 12 : 6));
        counts.set(id, (counts.get(id) || 0)+1);
        assert.ok(counts.get(id)<=2);
        prev=round.done;
      } else main.push(id);
      last.set(id, step);
      answer(round, stats, outcome);
      assert.equal(round.done, main.length);
    }
    assert.deepEqual(main, round.queue);
    assert.ok(counts.size > 0);
    assert.equal(advance(round,stats).current,null);
  }
});

test('旧存档无时间戳或正在答插题时可恢复，不跳题也不抹掉旧记录', () => {
  const stats = {q0:{attempts:2,errors:2,goal:3,streak:0}};
  const round = {mode:'order',queue:ids,done:10,total:ids.length,current:'q0',
    extra:true,recent:['q7','q8','q9'],untilReview:10};
  answer(round, stats);
  assert.equal(round.current, 'q10');
  assert.equal(round.done, 10);
  assert.equal(stats.q0.errors, 2);
  assert.equal(stats.q0.streak, 1);
  repeat(16, () => answer(round, stats));
  assert.equal(round.current,'q0');
  assert.equal(round.extra,true);
});

test('混合模式持续积压时，连续三次插错题后给已到期的正确回流留位', () => {
  const stats = {};
  const round = createRound(ids, 'mix', stats, low);
  for (const id of round.queue.slice(42)) record(stats,id,'wrong',{nowMs:0});
  record(stats,round.queue[41],'correct',{nowMs:0,slow:true});
  const slots = [];
  while (round.done<31) {
    if (round.extra) slots.push([round.done, active(stats[round.current])]);
    answer(round, stats);
  }
  assert.deepEqual(slots, [[6,true],[12,true],[18,true],[24,false],[30,true]]);
});

test('错题混合只重复仍未移出的题，已移出和普通题不参与穿插',()=>{
  const stats=Object.fromEntries(Array.from({length:30},(_,i)=>['q'+i,{errors:1,streak:i<24?0:4,goal:3}]));
  const ids=Object.keys(stats);
  const r=createRound(ids,'wrong',stats,()=>0.1,'mix');
  assert.equal(r.total,24);
  const retired=r.current;stats[retired].streak=3;
  let count=0,inserts=0;
  while(r.current!==null&&count++<90){
    if(r.extra){inserts++;assert.notEqual(r.current,retired);assert.ok(Number(r.current.slice(1))<24)}
    advance(r,stats,()=>0.1);
  }
  assert.ok(inserts>0&&count<90);
});
