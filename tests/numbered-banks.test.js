'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseQuestion}=require('../src/bank');
const {parseMarkdown}=require('../src/markdown');
const {catalog,signature}=require('../src/collections');
const {practice}=require('../src/session');
const stem='下列哪些数是偶数？';
const fence='```yiji-question\n';
const yiji=parseQuestion(fence+JSON.stringify({
  questionId:'original-42',stem:'42、'+stem,type:'multiple',
  options:['2','3','4','5'].map((text,n)=>({key:'ABCD'[n],text})),answers:['A','C']
})+'\n```','易记题库/题目/legacy/q_42.md');
const md=(prompt=stem,answer='BD')=>parseMarkdown(
  prompt+'\nA. 5\nB. 4\nC. 3\nD. 2\n答案：'+answer, '题库/第一章.md').questions[0];
const plain=md('### 1. '+stem);
const next=md('哪些数是奇数？','AC');
const last=md('还有一题','AD');
const bank=(id,...questions)=>({id,name:id,questions});
const sources=[bank('plain',plain,next),bank('old',yiji,last)];
const ids=['plain','old'];
const combined=(stats={},decisions)=>catalog(sources).join(ids,stats,decisions);
const slot=combined().id+'/order';
const snapshot=value=>JSON.parse(JSON.stringify(value));
const view=q=>JSON.stringify([q.options,q.correct]);
function newRun(data){
  const current=combined(data.stats);
  return practice([current],data);
}

test('普通 Markdown、旧版易记和换序多选仅合并题号，保留原始题干、文件和标识',()=>{
  const original=snapshot(sources);
  const all=combined();
  assert.equal(all.total,3);assert.equal(all.conflicts.length,0);
  assert.equal(all.duplicates,1);
  assert.equal(all.questions[0].id,plain.id);
  assert.equal(plain.id,md(stem).id);
  assert.deepEqual(sources,original);
  const raw=catalog(sources).join(['old']);
  assert.equal(raw.questions[0].stem,'42、'+stem);
  assert.equal(raw.questions[0].path,yiji.path);
  assert.equal(raw.questions[0].id,'original-42');
  assert.deepEqual(raw.questions[0].correct,[0,2]);
  for(const prefix of ['01. ','2．','９、','３） ',' 8) ','10 、 ']){
    assert.equal(signature({...yiji,stem:prefix+stem}),signature(plain),prefix);
  }
});
test('题号识别保留小数、年份、日期、纯数字、公式和数字枚举，已有自动 ID 不变',()=>{
  for(const prompt of ['1.5 与 2 相比','2024.03.02 的日期','2024年是哪一年？','2+3 等于几？','1、2、3 中的质数','2023、2024年数据','1.','$1.2x$ 的值','2．5 米']){
    const q=md(prompt);
    assert.equal(q.stem,prompt);
    assert.equal(signature(q),signature({...yiji,stem:prompt}));
  }
  const a=md('1.5 的倒数'),b=md('2.5 的倒数');
  assert.notEqual(signature(a),signature(b));
  // Old builds stripped the decimal prefix while computing automatic IDs.
  assert.equal(a.id,md('5 的倒数').id);
  const result=catalog([bank('one',a,b)]).join(['one']);
  assert.equal(result.total,2);assert.notEqual(result.questions[0].id,result.questions[1].id);
  assert.equal(md('1.5 的倒数 ^explicit').id,'md-id-explicit');
  assert.equal(md('17、1.5 的倒数').stem,'1.5 的倒数');
  assert.equal(md('1、2024年是哪一年？').stem,'2024年是哪一年？');
  assert.equal(md('1、2 和 3 是什么数？').stem,'1、2 和 3 是什么数？');
  assert.notEqual(signature(md('2024年')),signature(md('2025年')));
  assert.notEqual(md('1.').id,md('2.').id);
  const diagram=md('前一段插图\n![[题图.png]]\n1.5 的倒数');
  assert.equal(diagram.id,a.id);
  assert.equal(diagram.stem,a.stem);
});
test('冲突先选来源。另一版本的答题记录不可算到所选答案',()=>{
  const changed=md(stem,'AC');
  const stats={[changed.id]:{attempts:5,lastAt:800,errors:1,streak:1}};
  const db=catalog([bank('plain',changed),bank('old',yiji)]);
  const first=db.join(ids,stats);
  assert.equal(first.conflicts.length,1);
  const {key,sources:choices}=first.conflicts[0];
  assert.deepEqual(choices.map(c=>c.q.path),[changed.path,yiji.path]);
  const chosen=db.join(ids,stats,new Map([[key,choices[1].token]]));
  assert.equal(chosen.done,0);assert.equal(chosen.wrong.length,0);
  assert.equal(chosen.questions[0].id,'original-42');
  assert.equal(chosen.merge.aliases.has(changed.id),false);
  assert.equal(chosen.merge.excluded.has(changed.id),true);
  assert.equal(first.conflicts.length,1);
});
test('两份题都已有进度时，不覆盖任一单库的独立记录，不合计作答次数',()=>{
  const stats={
    [plain.id]:{attempts:7,errors:2,streak:3,lastAt:10},
    [yiji.id]:{attempts:2,errors:1,streak:0,lastAt:22}
  };
  const prior=snapshot(stats),db=catalog(sources);
  assert.equal(db.join(['plain'],stats).questions[0].id,plain.id);
  assert.equal(db.join(['plain'],stats).wrong.length,0);
  assert.equal(db.join(['old'],stats).wrong[0].id,yiji.id);
  assert.equal(db.join(ids,stats).done,1);assert.equal(db.join(ids,stats).wrong.length,1);
  assert.equal(db.join(ids,stats).questions[0].id,yiji.id);
  assert.equal(db.join([...ids].reverse(),stats).questions[0].id,yiji.id);
  assert.deepEqual(stats,prior);
});

function oldRun(){
  // This was the exact order before a numbered Yiji stem and a plain one
  // shared a comparison key. Give the same bank its pre-merge question list.
  const id=combined().id;
  return practice([bank(id,plain,next,yiji,last)]);
}
function mark(app,index=0){
  app.choose(index);app.confirm();app.confirm();
}
test('跨格式缩短队列后，旧题的多选草稿按内容换位，历史可翻、原件保留且只判一次',()=>{
  const old=oldRun();
  mark(old,1);mark(old,0);
  old.choose(0);old.choose(2);
  assert.equal(old.current().id,yiji.id);
  const data=snapshot(old.state),previous=snapshot(data.sessions[slot]);
  const stats=snapshot(data.stats);
  data.sessions['other/random']={unchanged:true};
  const p=newRun(data);
  assert.equal(p.resumed,true);
  assert.equal(p.run.round.total,3);assert.equal(p.run.round.done,2);
  assert.equal(p.run.round.extra,true);
  assert.deepEqual(p.run.selected,[3,1]);assert.equal(p.run.unknown,false);
  assert.deepEqual(p.state.beforeMerge[slot],previous);
  assert.deepEqual(p.state.stats,stats);
  assert.equal(p.browse(-1),true);
  assert.deepEqual(p.page().selected,[0]);assert.equal(p.page().q.id,next.id);
  p.home();p.confirm();
  assert.equal(p.run.result,'correct');assert.equal(p.state.stats[plain.id].attempts,2);
  assert.deepEqual(p.state.sessions['other/random'],{unchanged:true});
  assert.equal(p.state.stats[yiji.id],undefined);
  const q=newRun(snapshot(p.state));
  assert.equal(q.run.result,'correct');
  assert.equal(q.state.stats[plain.id].attempts,2);
  q.confirm();assert.equal(q.current().id,last.id);
  assert.deepEqual(q.state.beforeMerge[slot],previous);
  assert.equal(q.run.seen,3);assert.equal(q.run.pages.length,3);
});
test('交卷后尚未前进的题保留原题面和原选择，重开只翻页不重复判分',()=>{
  const old=oldRun();
  mark(old,0);mark(old,2);old.choose(2);old.confirm();
  const prior=snapshot(old.state);
  const page=prior.sessions[slot].pages.at(-1);
  const p=newRun(snapshot(prior));
  assert.equal(p.run.result,'wrong');assert.equal(p.page().result,'wrong');
  assert.deepEqual(p.page().q,page.q);
  assert.deepEqual(p.page().selected,page.selected);
  assert.deepEqual(p.state.stats,prior.stats);
  p.confirm();
  assert.equal(p.current().id,last.id);assert.deepEqual(p.state.stats,prior.stats);
  assert.equal(p.browse(-1),true);assert.equal(p.page().q.stem,'42、'+stem);
  assert.equal(p.page().index<=p.run.round.total,true);
});
test('只跳过尚未选择的重复位置，不丢“不知道”、旧插入次数或结算页',()=>{
  const old=oldRun();mark(old,-1);mark(old,2);
  const copy=snapshot(old.state);
  const round=copy.sessions[slot].round;
  round.insertions={['$'+plain.id]:1,['$'+yiji.id]:1};
  const p=newRun(copy);
  assert.equal(p.current().id,last.id);assert.equal(p.run.seen,2);
  assert.equal(p.run.round.insertions['$'+plain.id],2);
  old.choose(-1);
  const unsure=newRun(snapshot(old.state));
  assert.equal(unsure.run.unknown,true);assert.equal(unsure.run.round.extra,true);
  old.confirm();old.confirm();
  while(old.current()&&old.run.seen<12)mark(old,2);
  assert.equal(old.current(),undefined);
  const attempts=old.run.pages.map(page=>[page.q,page.selected,page.unknown,page.result]);
  const complete=newRun(snapshot(old.state));
  assert.equal(complete.current(),undefined);
  assert.equal(complete.run.pages.length,old.run.pages.length);
  assert.equal(complete.run.seen,old.run.seen);
  assert.deepEqual(complete.run.pages.map(page=>[page.q,page.selected,page.unknown,page.result]),attempts);
  assert.equal(complete.run.round.done,3);assert.equal(complete.run.round.total,3);
  assert.equal(complete.browse(-1),true);assert.equal(complete.page().index,3);
});
test('不被合并的单库不创建备份，不改进度键、题面和答题历史',()=>{
  const db=catalog(sources);
  const single=db.join(['old']);
  const old=practice([single]);
  old.choose(0);old.confirm();
  const data=snapshot(old.state);
  data.stats[plain.id]={attempts:5,lastAt:Date.now()+1000};
  const copy=snapshot(data);
  const p=practice([db.join(['old'],data.stats)],data);
  assert.equal(p.page().q.stem,'42、'+stem);
  assert.equal(p.current().id,yiji.id);
  assert.equal(p.run.result,'wrong');
  assert.deepEqual(data,copy);
  assert.equal(data.beforeMerge,undefined);
});
test('原冲突来源被用户排除后，没有把旧草稿或答错记录记到选中的来源上',()=>{
  const old=oldRun();old.choose(1);
  const data=snapshot(old.state),raw=snapshot(data.sessions[slot]);
  const conflict=catalog([bank('plain',md(stem,'AC'),next),sources[1]]);
  const row=conflict.join(ids).conflicts[0];
  const chosen=conflict.join(ids,{},new Map([[row.key,row.sources[1].token]]));
  const p=practice([chosen],data);
  assert.equal(p.run.result,null);assert.deepEqual(p.run.selected,[]);
  assert.deepEqual(p.state.stats,{});assert.deepEqual(p.state.beforeMerge[slot],raw);
  assert.equal(p.run.round.queue.includes(plain.id),false);
  assert.equal(p.run.round.queue.includes(yiji.id),true);
});

test('组库后较新的正确记录无法盖住另一份错题，旧错题和历史练习的草稿都能继续',()=>{
  for(const mode of ['wrong','history']){
    const stats={
      [plain.id]:{attempts:2,errors:0,streak:2,lastAt:700},
      [yiji.id]:{attempts:5,errors:1,streak:mode==='history'?3:0,lastAt:400}
    };
    const id=combined().id;
    const old=practice([bank(id,plain,next,yiji,last)],{version:1,stats,sessions:{},layout:'1234'});
    old.open(id,mode);
    old.choose(0);old.choose(2);
    const prior=snapshot(old.state),key=id+'/'+mode;
    const p=newRun(snapshot(prior));
    if(mode==='history')p.open(id,mode);
    assert.equal(p.resumed,true);
    assert.equal(p.current().id,yiji.id);
    assert.equal(p.wrong,mode==='history'?0:1);
    assert.deepEqual(p.run.selected,[3,1]);
    assert.equal(p.run.round.total,1);
    assert.deepEqual(p.state.beforeMerge[key],prior.sessions[key]);
    assert.deepEqual(p.state.stats,prior.stats);
    p.confirm();assert.equal(p.run.result,'correct');
    assert.deepEqual(p.state.stats[plain.id],prior.stats[plain.id]);
    assert.equal(p.state.stats[yiji.id].attempts,6);
  }
});
test('同题干已有的单库映射仍按最近时间选择，不会因旧错题而改变',()=>{
  const copy={...yiji,stem:plain.stem};
  const db=catalog([bank('plain',plain),bank('old',copy)]);
  const stats={
    [plain.id]:{attempts:1,errors:1,streak:0,lastAt:20},
    [copy.id]:{attempts:1,errors:0,streak:1,lastAt:40}
  };
  assert.equal(db.join(['plain'],stats).questions[0].id,copy.id);
  assert.equal(db.join(ids,stats).wrong.length,0);
});
