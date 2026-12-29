'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {eligible,makeLibrary}=require('../src/library');
const {practice}=require('../src/session');
const raw='行星？\nA 水星\nB 月球\n答案：A\n';
function fixture(){
  const notes=new Map([['题库/天文.md',raw]]);
  const reads=[],writes=[];
  const vault={
    getMarkdownFiles(){return [...notes.keys()].map(path=>({path}))},
    async cachedRead(file){reads.push(file.path);return notes.get(file.path)}
  };
  const io={async load(){return structuredClone(writes.at(-1))},async save(next){writes.push(structuredClone(next))}};
  return {vault,io,reads,writes,notes};
}
test('只自动读明确的题库，忽略归档、私有目录和普通 Markdown',async()=>{
  const f=fixture();
  for(const p of ['归档/收藏.题库.md','其他/归档/收藏.题库.md','题库/.hidden/f.md','日志.md','易记题库/题目/已保存.题库.md']) {
    assert.equal(eligible(p),false);f.notes.set(p,raw);
  }
  f.notes.set('课程/航天.题库.md',raw+raw);
  const lib=makeLibrary(f.vault,f.io);
  const {banks,skipped}=await lib.all();
  assert.equal(banks.length,2);assert.equal(skipped,1);
  assert.equal(f.reads.length,2);assert.equal(f.writes.length,1);
  await Promise.all([lib.sync(),lib.sync()]);
  assert.equal(f.writes.length,1);
  assert.equal(f.notes.get('题库/天文.md'),raw);
});
test('源文件改名、选项重排、修订答案后重新建立索引，保留身份与独立进度',async()=>{
  const f=fixture(),initial=await makeLibrary(f.vault,f.io).all();
  const previous=practice(initial.banks);
  previous.choose(-1);previous.confirm();
  const q=previous.current(),slot=previous.bank.id;
  f.notes.clear();f.notes.set('题库/改名.md','## 行星？\nA. 月球\nB. 水星\n答案:B\n解析：行星举例。');
  const lib=makeLibrary(f.vault,f.io);
  const data=await lib.all();
  assert.equal(data.banks[0].id,slot);
  assert.equal(data.banks[0].questions[0].id,q.id);
  assert.deepEqual(data.banks[0].questions[0].correct,[1]);
  const restored=practice(data.banks,JSON.parse(JSON.stringify(previous.state)));
  assert.equal(restored.wrong,1);assert.equal(restored.state.stats[q.id].errors,1);
  f.notes.clear();
  assert.equal((await lib.all()).banks.length,0);
  assert.equal(f.writes.at(-1).entries.length,0);
});
test('存档时修订选项顺序，不会把未交卷的选择套在新选项上',async()=>{
  const f=fixture(),lib=makeLibrary(f.vault,f.io);
  const s=practice((await lib.all()).banks);
  s.choose(0);
  f.notes.set('题库/天文.md','行星？\nA 月球\nB 水星\n答案：B');
  const next=practice((await lib.all()).banks,s.state);
  assert.equal(next.run.selected.length,0);
  assert.equal(next.confirm(),false);
});
test('索引写入失败保留可用题库，后续同步可重试',async()=>{
  const f=fixture();let warned=0;
  const writer=f.io.save;
  f.io.save=()=>{throw Error('disk')};
  const lib=makeLibrary(f.vault,f.io,()=>warned++);
  assert.equal((await lib.sync()).banks.length,1);
  assert.equal(warned,1);
  f.io.save=writer;
  await lib.sync();
  assert.equal(f.writes.length,1);
});
test('正确慢答只成为候选，后台或无效用时不会触发错题或破坏基线',()=>{
  const questions=Array.from({length:14},(_,i)=>({id:'q'+i,stem:'识别',options:['甲','乙'],correct:[0],multiple:false}));
  const app=practice([{id:'test',name:'计时',questions}]);
  for(let i=0;i<8;i++){app.choose(0);app.confirm(3000);app.confirm()}
  app.choose(0);app.confirm(9000);assert.equal(app.state.stats.q8.slow,true);
  assert.equal(app.wrong,0);assert.equal(app.run.result,'correct');
  app.confirm();app.choose(0);app.confirm(null);
  assert.equal(app.state.stats.q9.slow,false);
  app.confirm();app.choose(1);app.confirm(12000);
  assert.equal(app.wrong,1);assert.equal(app.state.models['single-short'].count,9);
});

test('改名后的笔记暂时读不到时暂停练习，重开后恢复原题库、草稿和分组编号',async()=>{
  const f=fixture(),lib=makeLibrary(f.vault,f.io);
  const [previous]=(await lib.all()).banks,app=practice([previous]);
  app.choose(1);
  f.notes.clear();f.notes.set('题库/新名.md',raw);
  const renamed=(await lib.sync()).banks[0];
  assert.equal(renamed.id,previous.id);
  const cached=f.vault.cachedRead;
  f.vault.cachedRead=async()=>{throw Error('busy')};
  const pending=await lib.sync();
  assert.deepEqual(pending.banks,[]);
  assert.match(pending.markerWarning,/新名\.md.*暂时/);
  assert.deepEqual(f.writes.at(-1).inactive,[{path:'题库/新名.md',id:previous.id}]);
  assert.ok(!JSON.stringify(f.writes.at(-1)).includes('水星'));
  f.vault.cachedRead=cached;
  const restored=await makeLibrary(f.vault,f.io).all();
  assert.equal(restored.markerWarning,undefined);
  assert.equal(restored.banks[0].id,previous.id);
  assert.deepEqual(practice(restored.banks,structuredClone(app.state)).run.selected,[1]);
});

test('同样的题库一起移动，题文同时变化也按文件改名事件恢复原来的归属',async()=>{
  const f=fixture();
  f.notes.set('题库/相同.md',raw);
  const lib=makeLibrary(f.vault,f.io);
  const original=(await lib.sync()).banks;
  for(const b of original){
    f.notes.delete(b.path);
    f.notes.set(b.path.replace('题库/','题库/课程/'),raw.replace('行星','天空'));
  }
  lib.rename('题库','题库/课程');
  const moved=(await lib.sync()).banks;
  for(const b of original)assert.equal(moved.find(c=>c.name===b.name).id,b.id);
  f.notes.clear();f.notes.set('题库/不明.md',raw.replace('行星','天空'));
  const unknown=(await lib.sync()).banks[0];
  assert.ok(!moved.some(b=>b.id===unknown.id));
});

test('无法读取既有索引时不拿空索引覆盖，重试后找回原编号',async()=>{
  const f=fixture(),lib=makeLibrary(f.vault,f.io);
  const initial=(await lib.sync()).banks[0];
  f.notes.clear();f.notes.set('题库/新名.md',raw);
  await lib.sync();
  const writes=f.writes.length;
  const load=f.io.load;
  const restart=makeLibrary(f.vault,f.io);
  for(const broken of [async()=>{throw Error('unavailable')},async()=>({version:7,entries:[]})]){
    f.io.load=broken;
    const failed=await restart.sync();
    assert.deepEqual(failed.banks,[]);assert.match(failed.markerWarning,/索引/);
    assert.equal(f.writes.length,writes);
  }
  f.io.load=load;
  assert.equal((await restart.sync()).banks[0].id,initial.id);
});
