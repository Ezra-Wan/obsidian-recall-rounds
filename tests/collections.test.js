'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {catalog,preferences,groupsFor,selection,checked}=require('../src/collections');
const {makeLibrary}=require('../src/library');
const prompt=(id,correct=[0],options=['一','二'],stem='选一')=>({id,stem,options,correct});
const bank=(id,...questions)=>({id,name:id,path:'题库/'+id+'.md',questions});
const one=bank('a',prompt('plain'));
const two=bank('b',prompt('legacy',[1],['二','一']),prompt('second',[1],undefined,'选二'));
const three=bank('c',prompt('alternative',[1]));
const data={plain:{attempts:1,errors:1,lastAt:1},second:{attempts:1,errors:2,streak:3}};

test('组库按题意和选项内容去重，调换顺序保留原来的进度，达标错题仅留在历史',()=>{
  const db=catalog([one,two]);
  const set=db.join(['a','b','b'],data);
  assert.equal(set.total,2);assert.equal(set.duplicates,1);assert.equal(set.done,2);
  assert.equal(set.conflicts.length,0);
  assert.deepEqual(set.wrong.map(q=>q.id),['plain']);
  assert.equal(db.join(['b','a']).id,set.id);
  const mirrored=db.join(['b'],data);
  assert.equal(mirrored.done,2);assert.equal(mirrored.wrong.length,1);
  assert.deepEqual(mirrored.wrong[0].correct,[1]);
  assert.equal(data.second.errors,2);
  assert.equal(db.join(['x','a']).missing,true);
});
test('答案冲突必须由人选来源，来源修订时旧选择失效，原题未被修改',()=>{
  const db=catalog([one,three]),set=db.join(['a','c']);
  assert.equal(set.conflicts.length,1);
  const row=set.conflicts[0];
  assert.deepEqual(row.sources.map(e=>e.bank.path),['题库/a.md','题库/c.md']);
  const decisions=new Map([[row.key,row.sources[1].token]]);
  const result=db.join(['a','c'],{},decisions);
  assert.equal(result.conflicts.length,0);
  assert.deepEqual(result.questions[0].correct,[1]);assert.deepEqual(one.questions[0].correct,[0]);
  const changed=bank('c',prompt('alternative',[0,1]));
  assert.equal(catalog([one,changed]).join(['a','c'],{},decisions).conflicts.length,1);
});
test('同一题库可多组引用，整组勾选互不影响，不可用笔记恢复后仍在原组',()=>{
  const cfg=preferences({version:1,groups:[
    {id:'g-math',name:'数学',ids:['a','b','b','future']},
    {id:'g-science',name:'科学',ids:['a']}],picks:{'g-math':['future']}});
  const groups=groupsFor(cfg,[one,two,three]);
  assert.deepEqual(groups.map(g=>g.ids),[['a','b'],['a'],['c']]);
  let picks=checked(cfg.picks,groups[0],null,true);
  assert.deepEqual(selection(groups,picks).map(g=>g.ids),[['a','b']]);
  picks=checked(picks,groups[1],null,true);
  picks=checked(picks,groups[0],'a',false);
  assert.deepEqual(selection(groups,picks).map(g=>g.ids),[['b'],['a']]);
  picks=checked(picks,groups[0],null,false);
  assert.deepEqual(selection(groups,picks).map(g=>g.ids),[['a']]);
  const restored=groupsFor(cfg,[one,two,three,bank('future')]);
  assert.deepEqual(selection(restored,picks).map(g=>g.ids),[['future'],['a']]);
  assert.deepEqual(cfg.picks,{'g-math':['future']});
  assert.throws(()=>preferences({...cfg,picks:{constructor:['a']}}),/无法识别/);
  assert.throws(()=>preferences({...cfg,groups:[cfg.groups[0],cfg.groups[0]]}),/无法识别/);
});
test('同一笔记的两份不同答案也需选来源，完全重复的题只入库一次',async()=>{
  const raw='选一\nA. 一\nB. 二\n答案：A\n';
  const note=raw+'---\n'+raw+'---\n'+raw.replace('答案：A','答案：B');
  const vault={getMarkdownFiles:()=>[{path:'题库/重复.md'}],cachedRead:async()=>note};
  const {banks,skipped}=await makeLibrary(vault).all();
  assert.equal(banks[0].questions.length,2);assert.equal(skipped,1);
  assert.equal(catalog(banks).join([banks[0].id]).conflicts.length,1);
});
test('两个不同问题沿用同一个手填题号时，组合练习的历史记录不会相互覆盖',()=>{
  const other=bank('d',prompt('plain',[0],undefined,'另一个问题'));
  const set=catalog([one,other]).join(['a','d'],data);
  assert.equal(set.total,2);assert.equal(set.done,1);
  assert.notEqual(set.questions[0].id,set.questions[1].id);
});

test('同题同 ID 但答案相反时，各自练习与选来源都只用对应历史',()=>{
  const {practice}=require('../src/session');
  const a=bank('a',prompt('shared',[0])),b=bank('b',prompt('shared',[1]));
  const old=practice([catalog([a]).join(['a'])]);
  old.choose(1);old.confirm();
  for(const legacy of [false,true]){
    const state=structuredClone(old.state);
    if(legacy)delete state.stats.shared.answerOrder;
    const original=structuredClone(state.stats.shared);
    const db=catalog([b,a],state.sessions);
    const preview=db.join(['a','b'],state.stats);
    const conflict=preview.conflicts[0];
    assert.equal(preview.done,0);assert.equal(preview.wrong.length,0);
    assert.equal(db.join(['b'],state.stats).done,0);
    assert.equal(db.join(['a'],state.stats).wrong.length,1);
    const chosen=db.join(['b','a'],state.stats,new Map([[conflict.key,conflict.sources[1].token]]));
    assert.equal(chosen.done,0);
    assert.equal(chosen.wrong.length,0);
    const session=practice([chosen],state);
    session.choose(1);session.confirm();
    assert.equal(session.run.result,'correct');
    assert.deepEqual(state.stats.shared,original);
    const restored=catalog([a,b],state.sessions);
    assert.equal(restored.join(['a'],state.stats).wrong.length,1);
    assert.equal(restored.join(['b'],state.stats).wrong.length,0);
    assert.equal(restored.join(['b'],state.stats).done,1);
    assert.equal(catalog([b]).join(['b'],state.stats).done,1);
    assert.deepEqual(state.stats.shared,original);
  }
});

test('旧答题记录缺少来源证据时不猜归属，选项换序保持冲突处理后的草稿',()=>{
  const {practice}=require('../src/session');
  const a=bank('a',prompt('ambiguous',[0])),b=bank('b',prompt('ambiguous',[1]));
  const history={ambiguous:{attempts:19,errors:4,streak:0}};
  const prior=structuredClone(history);
  const db=catalog([a,b]);
  for(const id of ['a','b'])assert.equal(db.join([id],history).done,0);
  const first=practice([db.join(['a'],history)],{version:1,stats:history,sessions:{}});
  first.choose(0);
  const single=catalog([a],first.state.sessions).join(['a'],history);
  assert.equal(single.questions[0].id,first.current().id);
  const resume=practice([single],structuredClone(first.state));
  assert.deepEqual(resume.run.selected,[0]);
  assert.deepEqual(history,prior);
});

test('代码选项只差缩进，改变组库顺序后仍按原文换位恢复草稿',()=>{
  const {parseMarkdown}=require('../src/markdown'),{practice}=require('../src/session');
  const code=n=>'~~~\nif x:\n'+' '.repeat(n)+'run()\n~~~';
  const source=swapped=>parseMarkdown(['<!-- quiz -->','Q：缩进','A.',code(swapped?4:2),'B.',code(swapped?2:4),'答案：'+(swapped?'B':'A'),'<!-- /quiz -->'].join('\n')).questions[0];
  const db=catalog([bank('a',source(false)),bank('b',source(true))]);
  const p=practice([db.join(['a','b'])]);
  p.choose(0);const resume=practice([db.join(['b','a'])],structuredClone(p.state));
  assert.deepEqual(resume.run.selected,[1]);
  assert.equal(resume.confirm(),true);assert.equal(resume.run.result,'correct');
});

test('自动编组名保留自定义名称，跳过重名，十以内和之后都按中文显示',()=>{
  const {nextGroupName}=require('../src/collections');
  const groups=[{name:'期末'},{name:'组二'}];
  assert.equal(nextGroupName(groups),'组一');
  groups.push({name:'组一'});
  assert.equal(nextGroupName(groups),'组三');
  for(const expected of ['组三','组四','组五','组六','组七','组八','组九','组十','组十一']){
    assert.equal(nextGroupName(groups),expected);groups.push({name:expected});
  }
});
test('改编组只转移已勾选来源，包括暂时没有索引的笔记，既有选择保持独立',()=>{
  const {regroup}=require('../src/collections');
  const before={'g-old':['a','hidden'],'g-b':['a'],ungrouped:['c']};
  const after=[{id:'g-b',ids:['a','c','extra']},{id:'g-new',ids:['a','hidden']}];
  assert.deepEqual(regroup(before,after),{'g-b':['a','c'],'g-new':['hidden'],ungrouped:[]});
  assert.deepEqual(regroup(before,[]),{ungrouped:['a','hidden','c']});
  assert.deepEqual(before,{'g-old':['a','hidden'],'g-b':['a'],ungrouped:['c']});
});
