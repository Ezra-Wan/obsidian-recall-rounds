'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {prepareQuizDirectory}=require('../src/quiz-store');
const {preferences}=require('../src/collections');

const dir='.settings/plugins/xigai-mirror',current=dir+'/quiz';
const old='.settings/plugins/yiji-practice';
const sample=()=>({
  'data.json':{version:1,stats:{q7:{errors:2}},sessions:{draft:{selected:[1]}},layout:'ASDF'},
  'question-index.json':{version:1,entries:[{path:'题库/例.md',id:'book42',questions:[{id:'q7'}]}]},
  'study-scope.json':{version:1,rules:{'题库/例.md':true}},
  'study-groups.json':preferences()
});
function disk(snapshot){
  const state=new Map([[dir+'/data.json',JSON.stringify({marks:{recall:2}})]]);
  for(const [name,v] of Object.entries(snapshot))state.set(old+'/'+name,typeof v==='string'?v:JSON.stringify(v));
  const before=new Map(state);
  const adapter={
    exists:async path=>state.has(path),
    read:async path=>{if(!state.has(path))throw Error('Missing file');return state.get(path)},
    mkdir:async path=>{assert.ok(!state.has(path));state.set(path,null)},
    write:async (path,data)=>state.set(path,data),
    remove:async path=>state.delete(path),
    rmdir:async (path,recursive)=>{assert.equal(recursive,false);state.delete(path)},
    rename:async (a,b)=>{
      assert.ok(state.has(a)&&!state.has(b));
      for(const [f,data] of [...state]){
        if(f===a||f.startsWith(a+'/')){state.set(b+f.slice(a.length),data);state.delete(f)}
      }
    }
  };
  const run=()=>prepareQuizDirectory({vault:{adapter,configDir:'.settings'}},{id:'xigai-mirror'});
  const verify=()=>{for(const [path,text] of before)assert.equal(state.get(path),text,path)};
  return {adapter,state,run,verify};
}
test('首次安装和只用 Recall 的旧库会获得独立选择题目录，不重写任何背诵记录',async()=>{
  const {run,state,verify}=disk({});
  assert.equal(await run(),current);
  assert.equal(state.size,2);
  assert.equal(await run(),current);verify();
});
test('只复制四个 Quiz 数据文件，保留进度、历史、草稿、键位、题目身份和分组，重载不重复导入',async()=>{
  const snapshot=sample();
  const {run,state,verify}=disk({...snapshot,'main.js':'unused','SKILL.md':'unused'});
  assert.deepEqual(await Promise.all([run(),run()]),[current,current]);
  for(const name of Object.keys(snapshot))assert.equal(state.get(current+'/'+name),JSON.stringify(snapshot[name]));
  assert.ok(!state.has(current+'/SKILL.md'));assert.ok(!state.has(current+'/main.js'));
  state.set(current+'/data.json','newer');
  await run();
  assert.equal(state.get(current+'/data.json'),'newer');
  verify();
});
test('半套旧记录也能导入，缺失的独立文件不会被伪造',async()=>{
  const {run,state,verify}=disk({'study-groups.json':preferences()});
  await run();verify();
  assert.equal(state.has(current+'/data.json'),false);
  assert.equal(state.has(current+'/study-groups.json'),true);
});
test('旧记录损坏或版本超出支持范围时拒绝导入，不发布不完整目录',async()=>{
  for(const name of Object.keys(sample()))for(const bad of ['{','null','{"version":99}']){
    const {run,state,verify}=disk({...sample(),[name]:bad});
    await assert.rejects(run());assert.equal(state.has(current),false);verify();
  }
});
test('写入中断、回读不符和目录改名失败时保留原件，下次可重试',async()=>{
  for(const where of ['write','read','rename']){
    const {run,state,verify,adapter}=disk(sample());
    const fn=adapter[where];
    adapter[where]=async(p,...args)=>{
      if(p.startsWith(dir+'/quiz-import-')){
        if(where==='read')return 'partial';
        throw Error('Read-only');
      }
      return fn(p,...args);
    };
    await assert.rejects(run());verify();
    assert.equal([...state.keys()].some(k=>k.startsWith(current)),false);
    adapter[where]=fn;
    await run();verify();
    assert.equal(state.get(current+'/data.json'),state.get(old+'/data.json'));
  }
});
test('复制过程中旧文件又被写入，不导入不同时间的混合快照',async()=>{
  const {run,state,adapter}=disk(sample());
  const write=adapter.write;
  adapter.write=async(...args)=>{await write(...args);state.set(old+'/data.json','changed')};
  await assert.rejects(run(),/changed/);
  assert.equal(state.get(old+'/data.json'),'changed');
  assert.equal(state.has(current),false);
});
test('不覆盖导入期间在目标位置新出现的记录',async()=>{
  const {run,state,adapter,verify}=disk(sample());
  const fn=adapter.write;
  adapter.write=async(...args)=>{await fn(...args);state.set(current,null);state.set(current+'/data.json','other')};
  await assert.rejects(run(),/already/);
  assert.equal(state.get(current+'/data.json'),'other');verify();
});
