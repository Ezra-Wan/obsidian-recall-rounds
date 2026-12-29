'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {acquireSkins,createRegistry}=require('../src/skin-registry');
const {snapshot}=require('../src/skin-renderer');
const {groupModel}=require('../src/skin-groups');

function fixture(){
  const prefs=new Map(),events=new Map();
  const workspace={
    on(name,fn){events.set(name,fn);return {name}},
    offref(ref){events.delete(ref.name)},
    trigger(name,data){events.get(name)?.(data)}
  };
  return {workspace,prefs,loadLocalStorage:key=>prefs.get(key),saveLocalStorage:(k,v)=>prefs.set(k,v)};
}
test('两份独立的安装在同一工作区只注册一次，先关哪一边都能继续使用',()=>{
  for(const first of [0,1]){
    const app=fixture(),ports=[acquireSkins(app),acquireSkins(app)];
    const other=acquireSkins(fixture());
    let found=0,api;
    app.workspace.trigger('rounds:skins:v1',v=>{found++;api=v});
    assert.equal(found,1);
    assert.equal(ports[0].api,api);assert.equal(ports[1].api,api);
    assert.notEqual(api,other.api);
    const off=api.registerSkin({api:1,id:'alpha',name:'A',views:{quiz:''}});
    assert.equal(api.select('alpha'),true);
    assert.equal(other.api.active(),'default');
    assert.equal(ports[0].current().views.quiz,'');
    assert.equal(ports[0].current().views.recall,undefined);
    ports[first].release();ports[first].release();
    assert.equal(ports[1-first].current().id,'alpha');
    assert.deepEqual([...app.prefs],[['rounds:skin:v1','alpha']]);
    off();off();assert.equal(api.active(),'default');
    ports[1-first].release();
    app.workspace.trigger('rounds:skins:v1',()=>found++);
    assert.equal(found,1);
    other.release();
  }
});
test('漏按钮或有未知动作仍可使用，卸载后回到默认，再次加载和手动恢复分开处理',()=>{
  const a=fixture(),r=createRegistry(a),api=r.api;
  const definition={api:1,id:'local.paper',name:'纸',views:{quiz:'<button data-action="later"></button>'},variables:{'--rr-title':'17px','--unrelated':'red'}};
  const dispose=api.registerSkin(definition);
  assert.equal(api.select('absent'),false);
  api.select(definition.id);
  assert.deepEqual(r.current().variables,{'--rr-title':'17px'});
  definition.views.quiz='changed';
  assert.match(r.current().views.quiz,/later/);
  assert.throws(()=>api.registerSkin(definition),/Duplicate/);
  assert.throws(()=>api.registerSkin({api:2,id:'future'}));
  assert.throws(()=>api.registerSkin({id:'default'}));
  dispose();
  const next=createRegistry(a);
  assert.equal(next.api.active(),'default');
  next.api.registerSkin(definition);
  assert.equal(next.api.active(),'local.paper');
  next.api.reset();
  const fresh=createRegistry(a);
  fresh.api.registerSkin(definition);assert.equal(fresh.api.active(),'default');
});
test('界面拿到的副本与原数据分开，修改嵌套列表不会影响练习',()=>{
  const input={choices:[{text:'甲'}]},copy=snapshot(input);
  assert.throws(()=>copy.choices[0].text='乙',TypeError);
  assert.throws(()=>copy.choices.pop(),TypeError);
  input.choices[0].text='丙';
  assert.equal(copy.choices[0].text,'甲');
});
test('同名的两类组按所属插件和 id 操作，禁用和无效操作不会启动练习',()=>{
  const log=[];
  const m=groupModel(['recall','quiz'].map(kind=>({
    kind,head:{ready:()=>true,filtered:()=>kind==='quiz',select:id=>log.push(kind+id),create:()=>log.push(kind+'+'),labels:['题目','筛选']},
    rows:[{group:{name:'默认',id:1,secret:'private'},done:2,total:5,edit:()=>log.push(kind+'edit'),details:{open:()=>log.push(kind+'info')},
      go:()=>log.push(kind+'go'),enabled:kind==='quiz'}]
  })));
  assert.equal(JSON.stringify(m.sections).includes('private'),false);
  const ref={kind:'quiz',id:1};
  assert.equal(m.run('start',{kind:'recall',id:1}),false);
  assert.equal(m.run('start',{kind:'quiz',id:99}),false);
  assert.equal(m.run('saved',ref),true);
  assert.equal(m.run('create',ref),true);
  assert.equal(m.run('start',ref),true);
  assert.equal(m.run('edit',{...ref,kind:'recall'}),true);
  assert.equal(m.run('details',ref),true);
  assert.deepEqual(log,['quiz1','quiz+','quizgo','recalledit','quizinfo']);
});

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
