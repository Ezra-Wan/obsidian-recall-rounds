'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {recallControls}=require('../src/recall-presenter');
test('题旁的勾、收藏、备注和免背走同一入口，笔记变化后旧按钮失效',()=>{
  let level=1,star=false,off=false,valid=true,notes=0;
  const host={mark:()=>level,isFavorite:()=>star,skipped:()=>off,valid:()=>valid,overall:()=>null,
    setMark:(_,n)=>level=n,setFavorite:(_,f)=>star=f,setQuestion:(_,s)=>off=s};
  const render=()=>recallControls(host,{title:'277、特点',hasRemark:true,key:'private',path:'private'},()=>notes++);
  const a=render();
  assert.equal(a.state.title,'277、特点');
  assert.doesNotMatch(JSON.stringify(a.state),/private/);
  assert.equal(a.dispatch('mark2'),true);
  assert.equal(level,2);
  assert.equal(a.dispatch('mark1'),false);
  assert.equal(render().dispatch('mark2'),true);assert.equal(level,1);
  assert.equal(render().dispatch('mark4'),false);
  assert.equal(render().dispatch('star'),true);assert.equal(star,true);
  assert.equal(render().dispatch('note'),true);assert.equal(notes,1);
  assert.equal(render().dispatch('skip'),true);assert.equal(off,true);
  assert.equal(render().dispatch('note'),false);assert.equal(notes,1);
  assert.equal(render().dispatch('mark3'),false);
  assert.equal(render().dispatch('skip'),true);assert.equal(off,false);
  const old=render();valid=false;
  for(const cmd of ['note','skip','mark1','mark2','mark3','star'])assert.equal(old.dispatch(cmd),false);
  assert.deepEqual([level,star,off,notes],[1,true,false,1]);
});
test('识题、题名同步和写回范围都能脱离 Obsidian 独立加载',()=>{
  for(const name of ['parser','review','remark','outline','edit','title-sync','recall-check','recall-presenter']){
    const value=require('../src/'+name);
    assert.ok(Object.keys(value).length>0);
  }
});

const {practice}=require('../src/session');
const {quizSnapshot,quizDispatch}=require('../src/quiz-presenter');
const fixtureBank=require('./practice-fixture');
test('交卷前不返回判分键、解析、路径或其他题',()=>{
  const b=structuredClone(fixtureBank);
  b.questions[0].path='private/path.md';
  b.questions[0].explanation='private_solution';
  const p=practice([b]);
  p.choose(0);
  const first=quizSnapshot(p);
  assert.equal(first.status,'live');
  assert.equal(first.stem,'Q0');
  assert.equal(first.choices.length,4);
  assert.equal(first.choices[0].selected,true);
  assert.doesNotMatch(JSON.stringify(first),/private|sample-|Q1|"correct":|test-bank/);
  p.browse(1);
  const future=quizSnapshot(p);
  assert.equal(future.canConfirm,false);
  assert.equal(future.solution,'');assert.equal(future.expected,'');
  p.home();p.confirm();
  const graded=quizSnapshot(p);
  assert.equal(graded.solution,'private_solution');
  assert.equal(graded.expected,'正确选项 B');
  assert.equal(graded.choices[0].state,'wrong');
  assert.equal(graded.choices[1].state,'missed');
  p.confirm();p.browse(-1);
  const past=quizSnapshot(p);
  assert.equal(past.canConfirm,false);assert.equal(past.picked,'你选了 A');
});
test('界面不能随意改分、跳到隐含历史或对预览页提交',()=>{
  const p=practice([fixtureBank]);
  const send=quizDispatch(p,{choose:i=>p.choose(i),submit:()=>p.confirm(),flip:d=>p.browse(d),
    order:v=>p.changeOrder(v),wrong:()=>p.toggleWrong(),home:()=>p.home()});
  assert.equal(send('confirm'),false);
  for(const [name,value] of [['choice',-1],['choice',20],['choice','1'],['mode','history'],['mode','wrong'],['keys','anything'],['save',{}],['__proto__',{}]])assert.equal(send(name,value),false);
  assert.equal(send('choice',1),true);
  assert.equal(send('next'),true);
  assert.equal(send('confirm'),false);
  assert.equal(send('choice',0),false);
  assert.equal(send('home'),true);
  assert.equal(send('confirm'),true);
  assert.equal(p.run.result,'correct');
  assert.equal(send('confirm'),true);
  assert.equal(p.state.stats['sample-0'].attempts,1);
});
