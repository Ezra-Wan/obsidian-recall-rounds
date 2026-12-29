'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {practice}=require('../src/session');
const fixture=require('./practice-fixture');

function submit(app, choices=app.current().correct) {
  for(const index of choices) app.choose(index);
  assert.equal(app.confirm(3000),true);
  assert.equal(app.browse(1),true);
}

test('预览不显示答案，前后翻页不判分、不改计时模型、不丢多选草稿',()=>{
  const bank=structuredClone(fixture);
  bank.questions[3].explanation='仅交卷后可见';
  const app=practice([bank]);
  assert.equal(app.browse(-1),false);
  submit(app);
  submit(app);
  app.choose(0); app.choose(2);
  const saved=structuredClone(app.state);
  for(const direction of [1,-1]){
    assert.equal(app.browse(direction),true);
    const view=app.page();
    assert.equal(view.kind,direction>0?'future':'past');
    assert.equal(view.index,3+direction);
    assert.equal(app.current().id,'sample-2');
    view.q.options.reverse();
    view.selected.push(3);
    assert.deepEqual(app.page().q.options,fixture.questions[view.index-1].options);
    if(direction>0){
      assert.deepEqual(view.q.correct,[]);
      assert.equal(view.q.explanation,'');
      assert.equal(view.result,null);
      assert.equal(app.browse(1),false);
    }
    app.choose(-1);
    assert.equal(app.confirm(50000),false);
    assert.equal(app.browse(-direction),true);
    assert.equal(app.page().kind,'live');
    assert.deepEqual(app.page().selected,[0,2]);
    assert.deepEqual(app.state,saved);
  }
});

test('错题本预览与实际翻题同步跳过已移出的题',()=>{
  const app=practice([fixture]);
  for(const q of fixture.questions) app.state.stats[q.id]={errors:1,streak:0};
  app.open('test-bank','wrong');
  app.state.stats['sample-1'].streak=3;
  assert.equal(app.browse(1),true);
  assert.equal(app.page().index,3);
  assert.equal(app.browse(-1),true);
  assert.equal(app.page().kind,'live');
  submit(app);
  assert.equal(app.page().index,3);
  assert.equal(app.browse(-1),true);
  assert.equal(app.page().index,1);
});

test('右翻已交卷题遵循原调度，重复出现的同一道题保留两次选择及当时解析',()=>{
  const bank=structuredClone(fixture);
  bank.questions[0].explanation='原解析';
  const app=practice([bank]);
  submit(app,[0]);
  submit(app);
  submit(app);
  assert.equal(app.page().extra,true);
  assert.equal(app.page().index,3);
  assert.equal(app.current().id,'sample-0');
  app.browse(1);
  assert.equal(app.page().index,4);
  assert.equal(app.page().kind,'future');
  assert.equal(app.home(),true);
  assert.equal(app.home(),false);
  submit(app);
  submit(app);
  assert.equal(app.page().kind,'summary');
  assert.equal(app.browse(1),false);
  bank.questions[0].explanation='修订';
  bank.questions[0].options.reverse();
  bank.questions[0].correct=[2];
  const restored=practice([bank],JSON.parse(JSON.stringify(app.state)));
  const saved=structuredClone(restored.state);
  const trail=[];
  while(restored.browse(-1)){
    const view=restored.page();
    assert.equal(view.kind,'past');
    trail.push([view.index,view.extra,view.selected,view.result]);
    if(view.q.id==='sample-0'){
      assert.equal(view.q.explanation,'原解析');
      assert.deepEqual(view.q.options,fixture.questions[0].options);
      assert.deepEqual(view.q.correct,[1]);
    }
  }
  assert.deepEqual(trail,[
    [4,false,[0,2,3],'correct'],[3,true,[1],'correct'],
    [3,false,[0,1,2],'correct'],[2,false,[2],'correct'],[1,false,[0],'wrong']
  ]);
  restored.home();
  assert.equal(restored.page().kind,'summary');
  assert.deepEqual(restored.state,saved);
});

test('旧版只迁移最后已提交的答案，不虚构早先记录，不重复判分',()=>{
  const app=practice([fixture]);
  submit(app);
  app.choose(-1);
  app.confirm();
  delete app.run.pages;
  const restored=practice([fixture],structuredClone(app.state));
  assert.equal(restored.page().index,2);
  assert.equal(restored.browse(-1),false);
  restored.open('test-bank','order');
  assert.equal(restored.browse(1),true);
  assert.equal(restored.browse(-1),true);
  assert.equal(restored.page().unknown,true);
  assert.equal(restored.page().result,'unknown');
  assert.equal(restored.browse(-1),false);
  assert.equal(restored.run.seen,2);
  assert.equal(restored.state.stats['sample-1'].attempts,1);
  restored.open('test-bank','mix');
  assert.equal(restored.page().kind,'live');
  assert.equal(restored.page().canPrev,false);
  restored.open('test-bank','order',true);
  assert.equal(restored.page().index,1);
  assert.equal(restored.page().canPrev,false);
});
