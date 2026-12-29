'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {active, record, createRound, advance} = require('../src/engine');
const {practice} = require('../src/session');
const day = 86_400_000;
const ids = Array.from({length: 90}, (_, i) => 'q' + i);
const high = () => 0.99999; // Keep the initial order to isolate the sampling probability.
const low = () => 0;

function retired(stats, id, time, outcome='wrong', slow=false) {
  const write = value => record(stats, id, value, {nowMs:time, slow});
  write(outcome);
  for (let i=0; i<(outcome==='unknown' ? 4 : 3); i++) write('correct');
  assert.equal(active(stats[id]),false);
}
// Create a pending mix slot with the target well outside the 16-answer tail.
function pick(stats, time, draw=0, mode='mix') {
  const r = createRound(ids, mode, stats, high);
  r.nextMix = 18;
  for (let i=0;i<18;i++) advance(r, stats, () => draw, time);
  return r.extra ? r.current : null;
}
test('移出后整整 24 小时才有额外抽查，跨零点、慢答和系统时钟回退都不能提前', () => {
  for (const outcome of ['wrong','unknown']) {
    for (const slow of [false,true]) {
      const stats = {};
      const cleared = day-300;
      retired(stats,'q70',cleared,outcome,slow);
      for (const delta of [-day,0,600,day-1]) {
        assert.equal(pick(stats, cleared+delta),null);
      }
      assert.equal(pick(stats, cleared+day),'q70');
      assert.equal(pick(stats, cleared+day,0,'order'),null);
      assert.equal(pick(stats, cleared+day,0,'random'),null);
      assert.equal(createRound(ids,'wrong',stats,low).total,0);
      assert.deepEqual(createRound(ids,'history',stats,low).queue,['q70']);
    }
  }
});
test('间隔答对后同等条件的抽取权重为 8、4、2、1，过去反复出错不导致永久加权', () => {
  let stats={};
  for(let i=0;i<20;i++)record(stats,'q70','wrong',{nowMs:0});
  retired(stats,'q70',0);
  for(const [i,weight] of [8,4,2,1,1].entries()){
    const now=(i+1)*day;
    record(stats,'q71','correct',{nowMs:now-day});
    const chance=weight/(weight+1);
    assert.equal(pick(stats,now,chance-0.0001),'q70');
    assert.equal(pick(stats,now,chance+0.0001),'q71');
    record(stats,'q70','correct',{nowMs:now});
    assert.equal(stats.q70.spacedWins,Math.min(3,i+1));
    assert.equal(stats.q70.errors,21);
    stats=JSON.parse(JSON.stringify(stats));
  }
});
test('短时间反复练习不能冒充间隔答对，最后作答重新计时，再出错恢复优先级', () => {
  const stats={};
  retired(stats,'q70',0);
  for(let i=1;i<=5;i++)record(stats,'q70','correct',{nowMs:i});
  assert.equal(stats.q70.spacedWins,0);
  assert.equal(pick(stats,day),null);
  record(stats,'q70','correct',{nowMs:day+5});
  assert.equal(stats.q70.spacedWins,1);
  assert.equal(pick(stats,day+6),null);
  record(stats,'q70','unknown',{nowMs:day+7});
  assert.ok(active(stats.q70));
  assert.equal(stats.q70.spacedWins,undefined);
  assert.equal(stats.q70.goal,4);
  for(let i=1;i<=4;i++) {
    record(stats,'q70','correct',{nowMs:day+7+i});
    assert.equal(active(stats.q70),i<4);
  }
  assert.equal(pick(stats,2*day+11),'q70');
  assert.equal(stats.q70.errors,2);
});
test('旧存档缺少间隔次数或时间时仍能练习，选题不改写旧记录', () => {
  const stats={q70:{attempts:4,errors:1,streak:3,goal:3},q71:{errors:1,streak:4,goal:4,lastAt:0}};
  const old=structuredClone(stats);
  assert.equal(pick(stats,day),'q70');
  assert.equal(pick(stats,day,.95),'q71');
  assert.deepEqual(stats,old);
  record(stats,'q70','correct',{nowMs:day});
  assert.equal(stats.q70.spacedWins,0);
});
test('正常主线、主动重练和历史记录不受 24 小时限制。连续答对规则跨模式生效', () => {
  const bank={id:'only',questions:[{id:'q',stem:'one',options:['a','b'],correct:[0]}]};
  let p=practice([bank]);
  for(const [mode,choice,left] of [['order',1,1],['wrong',0,1],['mix',0,1],['wrong',0,0],['history',0,0],['history',1,1]]) {
    p.open('only',mode,true);
    assert.equal(p.current().id,'q');
    p.choose(choice);p.confirm();
    assert.equal(p.wrong,left);
    p=practice([bank],structuredClone(p.state));
  }
  p.open('only','wrong',true);
  assert.equal(p.current().id,'q');
  assert.equal(p.state.stats.q.streak,0);
});
