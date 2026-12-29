'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const release=process.env.QUIZ_PLUGIN_DIR||path.join(__dirname,'../dist/xigai-mirror');
const markdown=['# 问题','','三颗行星','',String.fromCharCode(96).repeat(3)+'yiji-question',
 JSON.stringify({questionId:'one',stem:'离太阳最近的是？',type:'single',options:[{key:'A',text:'金星'},{key:'B',text:'水星'}],answers:['B']}),
 String.fromCharCode(96).repeat(3)].join('\n');

const fakeWindow={setTimeout,clearTimeout,getComputedStyle:()=>({getPropertyValue:()=>'#aaaaaa'}),
  addEventListener(){},removeEventListener(){}};
class Element {
 constructor(tag='root'){
   this.tag=tag;this.value="";this.dataset={};this.ownerDocument={defaultView:fakeWindow,createElement:x=>new Element(x)};this.children=[];
   this.style={setProperty(){},removeProperty(){}};
   this.classList={add:(...xs)=>{this.className=[this.className,...xs].filter(Boolean).join(' ')},toggle(){},remove(){}};this.events={};this.attrs={};
 }
 setAttribute(k,v){this.attrs[k]=v}
 getAttribute(k){return this.attrs[k]}
 append(...nodes){for(const n of nodes)this.appendChild(typeof n==='string'?Object.assign(new Element('text'),{textContent:n}):n)}
 appendChild(n){this.children.push(n);n.parentElement=this}
 insertBefore(n,target){if(n.parentElement)n.remove();this.children.splice(this.children.indexOf(target),0,n);n.parentElement=this}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null}
 click(){if(!this.disabled)this.onclick({preventDefault(){},stopPropagation(){}})}
 contains(node){return this.all().includes(node)}
 querySelectorAll(){return []}
 replaceChildren(...children){this.children=[];this.textContent='';for(const child of children)this.appendChild(child)}
 focus(){}
 select(){}
 scrollIntoView(){}
 closest(){return null}
 addEventListener(k,fn){this.events[k]=fn}
 removeEventListener(k){delete this.events[k]}
 all(){return [this,...this.children.flatMap(e=>e.all())]}
 querySelector(cls){return this.all().find(e=>e.className?.split(' ').includes(cls.slice(1)))}
 sendKey(type,k,mod={}){
   let stopped=false;
   this.events[type]?.({target:this,key:k,preventDefault(){},stopPropagation(){stopped=true},...mod});
   return stopped;
 }
 down(k,mod){return this.sendKey('keydown',k,mod)}
 up(k,mod){return this.sendKey('keyup',k,mod)}
 key(k,mod){
   const stopped=this.down(k,mod);this.up(k,mod);
   return stopped;
 }
}
class Modal{
 constructor(app){this.app=app;this.modalEl=new Element();this.contentEl=new Element()}
 setTitle(value){this.title=value}
 open(){this.ready=this.onOpen()}
 close(){this.onClose()}
}
class Plugin{
 constructor(vault){this.app={vault};this.writes=[];this.concurrent=0;this.peak=0;}
 addCommand(config){this.action=config.callback;(this.commands??={})[config.id]=config.callback}
 addStatusBarItem(){return this.status=new Element('div')}
 addRibbonIcon(id,label,click){this.click=click;return this.ribbon=new Element('div')}
 async loadData(){return this.stored??null}
 async saveData(state){
   this.concurrent++;this.peak=Math.max(this.peak,this.concurrent);
   await new Promise(resolve=>setImmediate(resolve));
   this.stored=state;this.writes.push(state);this.concurrent--;
 }
}
function getPlugin(overrides={}){
 const mod={exports:{}};
 const init=vm.compileFunction(fs.readFileSync(path.join(release,'main.js'),'utf8')+"\nmodule.exports=load('./quiz-plugin');",['module','require']);
 init(mod,id=>{assert.equal(id,'obsidian');return {Plugin,Modal,Notice:class{},...overrides}});
 // Exercise the Quiz feature against its original storage and event fixtures.
 // The packaged entry point is exercised separately in the integration tests.
 class PracticeHost extends Plugin {
   get directory(){return this.manifest?.id&&(this.manifest.dir||this.app.vault.configDir+'/plugins/'+this.manifest.id)}
 }
 const {constructor,...members}=Object.getOwnPropertyDescriptors(mod.exports.prototype);
 Object.defineProperties(PracticeHost.prototype,members);
 return PracticeHost;
}
// Tests about the answer engine use an already configured group. Fresh vault
// tests below create their groups through the actual editor and menu actions.
async function loadConfigured(p){
  await p.onload();
  const {banks}=await p.library.all();
  p.study.config.groups[0].ids=banks.map(b=>b.id);
}
function setName(dialog,name){
  const field=dialog.contentEl.querySelector('.xr-group-name');
  field.value=name;field.oninput?.();field.events.input?.();
}
function chooseNotes(dialog,paths){
  const boxes=dialog.contentEl.all().filter(n=>n.dataset.note);
  for(const path of paths)assert.ok(boxes.some(b=>b.dataset.note===path),'找不到 '+path);
  for(const box of boxes){
    box.checked=paths.includes(box.dataset.note);box.onchange();
  }
}
function saveGroup(p,name,paths){
  const modal=p.groupDialog;assert.ok(modal);
  if(name!=null)setName(modal,name);
  if(paths)chooseNotes(modal,paths);
  modal.contentEl.querySelector('.xr-save').click();
  assert.ok(!p.groupDialog);
}
function rowsOf(lab,kind='quiz'){
  return lab.find('sv-'+kind).querySelector('.sv-group-list').children;
}
function groupEdit(lab,p,index,name,paths){
  if(index==null)lab.named('新建选择题组').click();
  else rowsOf(lab)[index].querySelector('.sv-manage').click();
  saveGroup(p,name,paths);
}
function practiceRow(lab,index=0){
  const btn=rowsOf(lab)[index].querySelector('.sv-go');
  assert.ok(!btn.disabled);btn.click();
}
function mode(lab,name){
  const get=()=>lab.root().all().find(n=>n.attrs.role==='radio'&&n.attrs['aria-label']===name);
  const button=get();assert.ok(button,name);button.click();
  assert.equal(get().attrs['aria-checked'],'true');
}

const vault={getMarkdownFiles:()=>[{path:'易记题库/题目/星空/q_one.md'}],cachedRead:async()=>markdown};
test('打包版可通过入口打开，关闭时释放监听，连续按键串行存档，不写回笔记',async()=>{
 const P=getPlugin(),p=new P(vault);
 await loadConfigured(p);p.action();await p.dialog.ready;
 const el=p.dialog.contentEl;
 assert.equal(el.querySelector('.yp-stem').textContent,'离太阳最近的是？');
 assert.equal(el.key('1',{ctrlKey:true}),false);
 assert.equal(el.key('1',{isComposing:true}),false);
 assert.equal(el.key('1'),true);el.key('2');el.key(' ');el.key(' ',{repeat:true});
 assert.equal(el.querySelector('.yp-result').children[0].textContent,'答对了');
 p.dialog.close();assert.equal(el.events.keydown,undefined);
 p.action();await p.dialog.ready;
 assert.equal(p.peak,1);assert.equal(p.stored.stats.one.attempts,1);
 assert.equal(p.dialog.contentEl.querySelector('.yp-result').children[0].textContent,'答对了');
 p.dialog.contentEl.key(' ');await p.writing;
 assert.equal(p.stored.stats.one.attempts,1);
 assert.ok(p.dialog.contentEl.querySelector('.yp-end'));
 p.onunload();assert.equal(p.dialog,null);
});
test('打包版空库不写入，不覆盖无法识别的进度',async()=>{
 const P=getPlugin(),p=new P({getMarkdownFiles:()=>[]});
 await p.onload();p.action();await p.dialog.ready;
 assert.match(p.dialog.contentEl.textContent,/没有找到/);p.dialog.close();
 Object.assign(p.app.vault,vault);p.stored={version:999};p.action();await p.dialog.ready;
 assert.match(p.dialog.contentEl.textContent,/存档格式不兼容/);
 assert.equal(p.writes.length,0);p.onunload();
});
test('打包版自动导入并建立独立索引，修订时不覆盖正在作答的一轮',async()=>{
  const P=getPlugin(),file={path:'题库/测验.md'};
  let note='题干？\nA 对\nB 错\n答案：A';
  const handlers={},disk=new Map(),vault={configDir:'.obsidian',
    getMarkdownFiles:()=>[file],cachedRead:async()=>note,
    on:(ev,fn)=>{handlers[ev]=fn;return ev},
    adapter:{exists:async k=>disk.has(k),read:async k=>disk.get(k),write:async(k,s)=>disk.set(k,s)}};
  const p=new P(vault);p.manifest={id:'yiji-practice'};p.registerEvent=()=>{};
  p.app.workspace={onLayoutReady:cb=>cb()};
  await loadConfigured(p); p.action();await p.dialog.ready;
  const fileKey='.obsidian/plugins/yiji-practice/question-index.json';
  assert.equal(disk.size,1);assert.equal(JSON.parse(disk.get(fileKey)).entries[0].questions.length,1);
  note=note.replace('题干','新题干');handlers.modify(file);
  await new Promise(resolve=>setTimeout(resolve,800));
  assert.equal(JSON.parse(disk.get(fileKey)).entries[0].questions[0].stem,'新题干？');
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'题干？');
  p.dialog.close();p.action();await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'新题干？');
  assert.equal(p.writes.length,0);p.onunload();
});
test('翻题按钮和方向键共用只读浏览，空格回到草稿，回看时保留选择和解析',async()=>{
  const P=getPlugin(),file={path:'题库/天文.md'};
  const p=new P({getMarkdownFiles:()=>[file],cachedRead:async()=>
    '第一题？\nA 对\nB 错\n答案：A\n解析：第一题解析\n第二题？\nA 一\nB 二\n答案：B\n解析：不能提前展示'});
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl,find=cls=>el.querySelector('.yp-'+cls);
  assert.equal(find('prev').disabled,true);
  assert.equal(find('home'),undefined);
  el.key('2');await p.writing;
  const count=p.writes.length;
  find('next').onclick();
  assert.equal(find('stem').textContent,'第二题？');
  assert.equal(find('kind').textContent,'单选题');
  assert.equal(find('result'),undefined);
  assert.equal(find('forget').disabled,true);
  assert.equal(find('action').disabled,true);
  assert.equal(find('space'),undefined);
  const jump=find('home');
  assert.equal(jump.parentElement,find('nav'));
  assert.equal(jump.attrs['aria-label'],'回到当前题');
  assert.equal(jump.attrs['aria-keyshortcuts'],'Space');
  find('action').click();find('forget').click();find('choice').click();
  assert.equal(find('stem').textContent,'第二题？');
  jump.click();jump.click();await p.writing;
  assert.equal(find('stem').textContent,'第一题？');
  assert.equal(find('home'),undefined);
  assert.equal(find('action').disabled,false);
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  assert.equal(p.writes.length,count);
  el.key('ArrowRight');
  assert.equal(find('choice').disabled,true);
  assert.equal(find('next').disabled,true);
  assert.equal(find('note'),undefined);
  assert.equal(find('progress').style.width,'0%');
  el.key('1');el.key(' ');await p.writing;
  assert.equal(find('stem').textContent,'第一题？');
  assert.equal(p.writes.length,count);
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  el.key(' ');el.key('ArrowRight');el.key('2');await p.writing;
  const savedCount=p.writes.length;
  assert.equal(find('progress').style.width,'50%');
  el.key('ArrowLeft');
  assert.equal(find('kind').textContent,'判断题');
  assert.equal(find('choice').disabled,true);
  assert.equal(find('action'),undefined);
  assert.equal(find('home').attrs['aria-label'],'回到当前题');
  assert.equal(find('yours').textContent,'你选了 B');
  assert.equal(find('note').textContent,'第一题解析');
  assert.equal(find('progress').style.width,'50%');
  el.key('1');el.key('PageDown');el.key('PageUp');el.key(' ');await p.writing;
  assert.equal(p.writes.length,savedCount);
  assert.equal(find('stem').textContent,'第二题？');
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  el.key(' ');el.key(' ');
  assert.ok(find('end'));
  assert.equal(find('review').textContent,'答题记录');
  find('review').onclick();assert.equal(find('yours').textContent,'你选了 B');
  assert.equal(find('home').attrs['aria-label'],'返回总结');
  find('home').click();assert.ok(find('end'));
  find('review').click();
  el.key(' ');assert.ok(find('end'));await p.writing;
  assert.equal(Object.values(p.stored.stats).reduce((n,s)=>n+s.attempts,0),2);
  p.onunload();
});

class FakeItemView {
  constructor(leaf){this.leaf=leaf;this.contentEl=new Element();this.containerEl=new Element()}
}
class FakeSettings {
  constructor(app,plugin){this.app=app;this.plugin=plugin;this.id=plugin.manifest.id;this.containerEl=new Element()}
}
function iconLibrary(){
  const marks=new Map(),removed=[];
  const api={
    addIcon(id,svg){
      if(marks.has(id))throw Error('duplicate registration');
      marks.set(id,svg);
    },
    removeIcon(id){marks.delete(id);removed.push(id)},
    setIcon(el,id){
      if(!marks.has(id)&&!['list-checks','book-open','x'].includes(id))return;
      const svg=new Element('svg');svg.icon=id;el.appendChild(svg);
    }
  };
  return {marks,removed,api};
}
function studyWorkspace(iconApi={}){
  const {EventEmitter}=require('node:events');
  const w=new EventEmitter(),disk=new Map(),settings=new Map(),notes=new Map(),events=new EventEmitter();
  const leaves=[],reads=[],writes=[],panes=[],ribbons=[],tabs=[],factories=new Map();
  w.trigger=w.emit;w.setMaxListeners(30);
  w.onLayoutReady=fn=>fn();
  w.getLeavesOfType=kind=>kind==='markdown'?leaves:panes.filter(l=>l.view.getViewType()===kind);
  let active;
  w.getActiveFile=()=>active||leaves[0]?.view.file;
  w.leftSplit={};w.rightSplit={};w.rootSplit={};
  function pane(scope){
    const leaf={parent:{children:[]},getRoot:()=>scope,
      async setViewState({type}){
        this.view=factories.get(type)(this);
        panes.push(this);
        await this.view.onOpen();
      },
      detach(){
        if(!panes.includes(this))return;
        panes.splice(panes.indexOf(this),1);this.view.onClose();
      }
    };
    leaf.parent.children.push(leaf);
    return leaf;
  }
  w.openPopoutLeaf=opts=>{w.requestedSize=opts.size;return pane({})};
  w.getLeftLeaf=()=>pane(w.leftSplit);w.getRightLeaf=()=>pane(w.rightSplit);
  w.revealLeaf=leaf=>{w.revealed=leaf};
  function addNote(path,source){
    const file={path,extension:'md'};notes.set(file,source);
    const host=new Element(),contentEl=new Element();host.appendChild(contentEl);
    leaves.push({view:{file,contentEl,getMode:()=> 'source'}});
    return {file,host,contentEl};
  }
  const app={workspace:w,
    loadLocalStorage:key=>settings.get(key),saveLocalStorage:(key,value)=>{settings.set(key,value);if(key==='study-view:visible:v1')writes.push(value)},
    setting:{open(){},openTabById(id){this.activeTab=tabs.findLast(tab=>tab.id===id);this.activeTab.display()}},
    vault:{configDir:'.obsidian',on:events.on.bind(events),
      getMarkdownFiles:()=>[...notes.keys()],
      cachedRead:async f=>{reads.push(f.path);return notes.get(f)},
      adapter:{exists:async k=>disk.has(k),read:async k=>disk.get(k),write:async(k,v)=>disk.set(k,v)}}};
  const palette=new Map();
  function wire(p,id){
    Object.assign(p,{manifest:{id},app,registerEvent(){},
      addCommand(config){
        palette.set(id+':'+config.id,config);
        (this.commands??={})[config.id]=config.callback;
        return config;
      },
      removeCommand(key){palette.delete(id+':'+key)},
      registerView(type,factory){factories.set(type,factory)},
      addRibbonIcon(icon,name,click){
        const button=new Element();button.onclick=click;this.ribbon=button;
        button.label=name;button.icon=icon;
        button.remove=()=>{const i=ribbons.indexOf(button);if(i>=0)ribbons.splice(i,1)};
        ribbons.push(button);return button;
      },
      addSettingTab(tab){tabs.push(tab)}
    });
    return p;
  }
  class TestMenu{
    constructor(){this.items=new Map();this.icons=new Map()}
    addItem(setup){
      const icons=this.icons;let name;
      const item={setTitle(n){name=n;return this},setIcon(id){icons.set(name,id);return this},onClick:fn=>this.items.set(name,fn)};
      setup(item);return this;
    }
    showAtMouseEvent(){w.menu=this.items;w.menuIcons=this.icons}
  }
  async function start(stored){
    const P=getPlugin({ItemView:FakeItemView,PluginSettingTab:FakeSettings,Menu:TestMenu,...iconApi});
    const p=wire(new P(app.vault),'yiji-practice');
    if(stored)p.stored=structuredClone(stored);
    await p.onload();await nextUpdate();
    return p;
  }
  function scope(file){
    let click,title;
    const item={setTitle(t){title=t;return this},setIcon(){return this},onClick(fn){click=fn}};
    w.trigger('file-menu',{addItem:fn=>fn(item)},file);
    return {click,title};
  }
  const root=()=>panes[0]?.view.contentEl;
  function focus(note){active=note.file;w.trigger('file-open',active)}
  const find=cls=>root()?.querySelector('.'+cls);
  const named=name=>root()?.all().find(e=>e.attrs['aria-label']===name||e.tag==='button'&&e.children.some(n=>n.textContent===name));
  return {palette,start,w,events,disk,scope,addNote,app,settings,reads,writes,panes,wire,ribbons,tabs,find,root,focus,named};
}
const nextUpdate=()=>new Promise(resolve=>setTimeout(resolve,15));

test('首次打开主组为空，明确添加笔记后才练习，切换文件和折叠都保留范围与草稿',async()=>{
  const lab=studyWorkspace();
  const left=lab.w.getLeftLeaf,dimensions=[];
  lab.w.getLeftLeaf=split=>{
    assert.equal(split,true);
    const leaf=left(),learn=leaf.parent,files={setDimension:n=>dimensions[0]=n};
    learn.parent={children:[files,learn]};learn.setDimension=n=>dimensions[1]=n;
    return leaf;
  };
  const first=lab.addNote('题库/A.md','甲？\nA 是\nB 否\n答案：A');
  const second=lab.addNote('题库/B.md','乙？\nA 一\nB 二\n答案：B');
  const other=lab.addNote('日记.md','不在范围');
  const p=await lab.start();
  assert.equal(lab.ribbons.length,1);assert.equal(lab.panes.length,1);
  assert.equal(lab.w.requestedSize,undefined);
  assert.equal(lab.panes[0].getRoot(),lab.w.leftSplit);
  assert.deepEqual(dimensions,[50,50]);
  assert.equal(first.host.children.length,1);assert.equal(other.host.children.length,1);
  assert.equal(lab.reads.includes('日记.md'),false);assert.equal(p.status,undefined);
  assert.equal(lab.find('sv-count').textContent,'0 / 0');
  assert.ok(lab.named('默认选择题组'));assert.equal(lab.find('sv-go').disabled,true);
  lab.focus(second);lab.focus(other);assert.equal(p.study.currentRequest().ids.length,0);
  groupEdit(lab,p,0,'今天',['题库/B.md']);assert.ok(lab.named('今天'));
  lab.find('sv-primary').click();await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'乙？');
  p.dialog.contentEl.key('2');
  lab.w.trigger('study-view:change-v1',false);
  await p.writing;await nextUpdate();
  assert.equal(p.dialog,null);
  assert.equal(Object.keys(p.stored.stats).length,0);
  assert.equal(lab.panes.length,0);assert.equal(lab.ribbons.length,1);
  assert.equal(p.ribbon.attrs['aria-expanded'],'false');
  lab.w.trigger('study-view:change-v1','true');assert.equal(p.study.visible,false);
  p.ribbon.click();await nextUpdate();
  lab.find('sv-primary').click();await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-choices').children[1].attrs['aria-pressed'],'true');
  p.dialog.contentEl.key(' ');p.dialog.close();await p.writing;
  assert.equal(lab.find('sv-count').textContent,'1 / 1');lab.focus(first);
  assert.equal(lab.find('sv-count').textContent,'1 / 1');assert.equal(p.study.currentRequest().ids[0],bankKey('题库/B.md'));
  lab.find('sv-fold').click();await nextUpdate();
  assert.deepEqual(lab.writes,[true,false]);
  assert.equal(lab.settings.get('study-view:visible:v1'),false);
  p.onunload();assert.equal(lab.ribbons.length,0);
  const next=await lab.start();
  assert.equal(next.study.visible,false);assert.equal(lab.panes.length,0);
  next.commands['toggle-study-view']();await nextUpdate();
  lab.w.trigger('layout-change');assert.equal(lab.panes.length,1);
  next.onunload();assert.equal(lab.panes.length,0);
});


test('右键选定范围与学习视图分开保留，目录改名迁移排除项，关闭时仍可加入',async()=>{
  const lab=studyWorkspace(),folder={path:'课程',children:[]};
  const a=lab.addNote('课程/甲.md','甲？\nA 一\nB 二\n答案：A');
  const b=lab.addNote('课程/乙.md','乙？\nA 一\nB 二\n答案：B');
  const p=await lab.start();
  assert.equal(lab.scope(folder).title,'加入学习范围');
  assert.equal(lab.scope({path:'归档',children:[]}).click,undefined);
  p.commands['toggle-study-view']();
  lab.scope(folder).click();await p.scopeWrites;await nextUpdate();
  assert.equal(a.host.children.length,1);
  p.commands['toggle-study-view']();
  await nextUpdate();assert.equal(a.host.children.length,1);assert.equal(b.host.children.length,1);
  assert.equal(lab.panes.length,1);groupEdit(lab,p,0,'甲',['课程/甲.md']);await p.groupWrites;
  assert.equal(lab.scope(b.file).title,'移出学习范围');
  lab.scope(b.file).click();await p.scopeWrites;
  assert.equal(b.host.children.length,1);
  folder.path='学习';a.file.path='学习/甲.md';b.file.path='学习/乙.md';
  lab.events.emit('rename',folder,'课程');await p.scopeWrites;
  p.onunload();
  const next=await lab.start();
  assert.equal(next.inScope('学习/甲.md'),true);assert.equal(next.inScope('学习/乙.md'),false);
  assert.equal(next.inScope('课程/甲.md'),false);
  assert.equal(a.host.children.length,1);assert.equal(b.host.children.length,1);assert.ok(lab.named('甲'));
  assert.equal(next.writes.length,0);
  next.onunload();
});

// Exercise both feature registration orders using the single bundle.
{
  test('安装包内包含共用分组控件和拨片样式',()=>{
    const compare=(file,other,from,to)=>{
      const block=name=>{
        const source=fs.readFileSync(name,'utf8').replaceAll('\r\n','\n');
        const start=source.indexOf(from),end=source.indexOf(to);
        assert.ok(start>=0&&end>start,'missing shared block in '+name);
        return source.slice(start,end);
      };
      assert.equal(block(file),block(other));
    };
    const peer=path.join(release,'main.js');
    compare(path.join(__dirname,'../src/group-controls.js'),peer,'// Shared Learn group controls.','// End shared Learn group controls.');
    compare(path.join(__dirname,'../styles.css'),path.join(path.dirname(peer),'styles.css'),'/* Shared Learn group controls.','/* End shared Learn group controls. */');
  });
  const icons=iconLibrary();
  const mod={exports:{}};
  vm.compileFunction(fs.readFileSync(path.join(release,'main.js'),'utf8'),['module','require'])(mod,id=>{
    assert.equal(id,'obsidian');
    return {Plugin:class{},ItemView:FakeItemView,PluginSettingTab:FakeSettings,...icons.api};
  });
  for(const first of ['quiz','recall'])test('先加载 '+first+' 时图标、窗格、设置均只有一个，卸载后另一模块接管',async()=>{
    const lab=studyWorkspace(icons.api),otherVault=studyWorkspace(icons.api);
    const copied=[];
    lab.w.containerEl=new Element();
    lab.w.containerEl.ownerDocument.defaultView={...fakeWindow,navigator:{clipboard:{writeText:async text=>copied.push(text)}}};
    const copyCommands=()=>[...lab.palette.values()].filter(c=>c.id==='copy-ai-import');
    const toggles=()=>[...lab.palette.values()].filter(c=>c.id==='toggle-study-view');
    const note=lab.addNote('题库/示例.md','判断？\nA 对\nB 错\n答案：A');
    const peer=lab.wire(new mod.exports(),'xigai-mirror');
    const doc=new Element().ownerDocument;doc.querySelectorAll=()=>[];
    Object.assign(peer,{document:doc,guideLang:'zh',idx:new Map(),items:[{members:[1],qs:[{key:'q1'},{key:'q2'}]}],
      obs:{disconnect(){},observe(){}},s:{marks:{q1:2},skip:{},sections:{},decks:[{id:1,name:'随手背'}],options:{}},
      targets:new WeakMap()});
    const changes=[];lab.w.on('study-view:change-v1',value=>changes.push(value));
    lab.settings.set('study-view:look:v2',{minimal:true});
    const isolated=await otherVault.start();
    if(first==='recall')peer.registerStudyView();
    const quiz=await lab.start();
    if(first==='quiz')peer.registerStudyView();
    await nextUpdate();
    assert.equal(lab.ribbons.length,1);assert.equal(lab.tabs.length,1);
    const learn=()=>{
      const hits=[...lab.palette.values()].filter(c=>/learn/i.test(c.name));
      assert.equal(hits.length,1);return hits[0];
    };
    assert.equal(learn().name,'Learn · 打开学习面板');
    assert.equal(copyCommands().length,1);
    await copyCommands()[0].callback();
    assert.match(copied[0],/<!-- quiz -->/);
    assert.match(copied[0],/### /);
    assert.match(copied[0],/node main\.js --check-quiz /);
    assert.match(copied[0],/node main\.js --check /);
    assert.doesNotMatch(copied[0],/随手背|示例\.md|q1/);
    peer.s.options.matching={levels:[],prefixes:['背：']};
    peer.s.options.autoGroup=0;
    await copyCommands()[0].callback();
    assert.match(copied[1],/背：/);
    assert.match(copied[1],/选择题组中勾选新笔记/);
    assert.match(copied[1],/加入背诵组/);
    assert.doesNotMatch(copied[1],/### /);
    const original=learn();
    assert.equal(toggles().length,1);
    const oldToggle=toggles()[0];
    assert.equal(lab.find('sv-title').textContent,'Rondino');
    assert.equal(lab.panes[0].view.getDisplayText(),'Rondino');
    assert.equal(otherVault.find('sv-title').textContent,'Rondino');
    assert.equal(lab.root().getAttribute('data-minimal'),'true');
    assert.equal(otherVault.root().getAttribute('data-minimal'),'false');
    assert.equal(lab.find('sv-kind-name'),undefined);
    assert.equal(lab.find('sv-config'),undefined);
    assert.equal(lab.panes[0].view.contentEl.all().filter(x=>x.className?.split(' ').includes('sv-settings')).length,1);
    for(const [kind,id] of [['quiz','list-checks'],['recall','book-open']]){
      const head=lab.find('sv-'+kind).querySelector('.sv-kind');
      const rail=head.querySelector('.sv-mode');
      assert.equal(rail.attrs.role,'radiogroup');
      const choices=rail.children.filter(b=>b.tag==='button');
      assert.deepEqual(choices.map(b=>b.attrs['aria-label']),kind==='quiz'?['选择题','错题本']:['背诵组','收藏题']);
      assert.equal(choices[0].children[0].children[0].icon,id);
      assert.ok(!head.querySelector('.sv-label'));
      const add=head.querySelector('.sv-tail');
      assert.equal(add.title,kind==='quiz'?'新建选择题组':'新建背诵组');
      for(const b of [...choices,add]){
        assert.equal(b.title,b.attrs['aria-label']);assert.ok(b.querySelector('.sv-symbol'));
      }
      assert.equal(choices[0].attrs['aria-checked'],'true');
      assert.deepEqual(head.children.filter(node=>node.tag==='button').map(b=>b.className),['sv-action sv-tail']);
    }
    assert.equal(icons.marks.size,2);
    assert.equal(lab.ribbons[0].icon,'rounds-learn-mark');
    assert.equal(otherVault.ribbons[0].icon,'rounds-learn-mark');
    assert.equal(lab.panes.length,1);assert.equal(peer.studyVisible,true);
    assert.equal(note.host.children.length,1);
    assert.ok(lab.find('sv-quiz'));assert.ok(lab.find('sv-recall'));
    assert.ok(lab.named('随机抽背'));assert.ok(lab.named('开始练习'));
    mode(lab,'错题本');assert.equal(lab.find('sv-recall').hidden,false);
    peer.version=2;peer.paint();assert.equal(lab.find('sv-recall').hidden,false);
    mode(lab,'收藏题');assert.equal(lab.find('sv-quiz').hidden,false);
    mode(lab,'选择题');mode(lab,'背诵组');
    const hideLearn=lab.find('sv-fold');
    assert.equal(hideLearn.children[0].icon,'x');
    assert.equal(hideLearn.attrs['aria-label'],'收起 Rondino');
    assert.equal(hideLearn.title,'收起 Rondino');
    hideLearn.click();await nextUpdate();
    assert.equal(peer.studyVisible,false);assert.equal(quiz.study.visible,false);
    assert.equal(lab.ribbons.length,1);assert.equal(lab.panes.length,0);
    assert.equal(isolated.study.visible,true);
    await learn().callback();
    await learn().callback();
    assert.equal(lab.w.revealed,lab.panes[0]);
    assert.equal(quiz.study.visible,true);assert.equal(lab.panes.length,1);
    assert.deepEqual(changes,[false,true]);assert.deepEqual(lab.writes,changes);
    assert.equal(quiz.writes.length,0);assert.deepEqual(peer.s.marks,{q1:2});
    const [owner,other]=first==='quiz'?[quiz,peer]:[peer,quiz];
    owner.onunload();await nextUpdate();
    assert.equal(copyCommands().length,1);
    await copyCommands()[0].callback();
    assert.equal(copied[2].includes('<!-- quiz -->'),first==='recall');
    assert.equal(copied[2].includes('背：'),first==='quiz');
    assert.notEqual(learn(),original);
    assert.equal(toggles().length,1);assert.notEqual(toggles()[0],oldToggle);
    oldToggle.callback();assert.equal(other.studyVisible??other.study.visible,true);
    assert.equal(lab.find('sv-title').textContent,'Rondino');
    assert.equal(lab.root().getAttribute('data-minimal'),'true');
    assert.equal(lab.ribbons[0].icon,'rounds-learn-mark');
    assert.equal(icons.marks.size,2);
    await original.callback();await learn().callback();
    assert.deepEqual(changes,[false,true]);
    assert.equal(lab.ribbons.length,1);assert.equal(lab.panes.length,1);
    assert.ok(lab.find(first==='quiz'?'sv-recall':'sv-quiz'));
    assert.equal(lab.find(first==='quiz'?'sv-quiz':'sv-recall'),undefined);
    lab.ribbons[0].click();await nextUpdate();
    assert.equal(lab.panes.length,0);assert.deepEqual(changes,[false,true,false]);
    other.onunload();assert.equal(lab.ribbons.length,0);assert.equal(copyCommands().length,0);assert.equal(toggles().length,0);
    assert.equal(icons.marks.size,2);
    isolated.onunload();assert.equal(icons.marks.size,0);
    assert.ok(![...lab.palette.values()].some(c=>/learn/i.test(c.name)));
  });
}

test('交卷才展开解析，答对、答错和不知道均显示，回看与续刷沿用交卷快照',async()=>{
  const file={path:'题库/解析.md'},P=getPlugin();
  let source='哪些数是质数？\nA 2\nB 4\nC 7\n答案：AC\n答案解析：\n2 和 7 是质数。\n4 可以写成 2 × 2。\n判断题？\nA 对\nB 错\n答案：A\n解析：判断依据';
  const p=new P({getMarkdownFiles:()=>[file],cachedRead:async()=>source});
  await loadConfigured(p);p.action();await p.dialog.ready;
  const find=cls=>p.dialog.contentEl.querySelector('.yp-'+cls);
  const key=k=>p.dialog.contentEl.key(k);
  const original='2 和 7 是质数。\n4 可以写成 2 × 2。';
  assert.equal(find('explanation'),undefined);
  key('1');key('3');assert.equal(find('explanation'),undefined);
  key('ArrowRight');assert.equal(find('note'),undefined);
  key(' ');key(' ');
  assert.equal(find('explanation').open,true);
  assert.equal(find('explanation-title').textContent,'答案解析');
  assert.equal(find('note').textContent,original);
  assert.equal(find('result').children[0].textContent,'答对了');
  key(' ');key('5');assert.equal(find('note'),undefined);key(' ');
  assert.equal(find('note').textContent,'判断依据');
  assert.equal(find('result').children[1].textContent,'正确选项 A');
  p.dialog.close();await p.writing;
  source=source.replace('判断依据','新版判断依据').replace('2 和 7 是质数。','新版解析。');
  p.action();await p.dialog.ready;
  assert.equal(find('note').textContent,'判断依据');
  key('ArrowLeft');assert.equal(find('note').textContent,original);
  key(' ');key(' ');find('endbuttons').children.find(n=>n.textContent==='再来一轮').click();
  key('1');key(' ');
  assert.equal(find('result').children[0].textContent,'漏选了');
  assert.equal(find('choices').children[2].querySelector('.yp-mark').textContent,'漏选');
  assert.equal(find('yours').textContent,'你选了 A');
  assert.equal(find('result').children[2].textContent,'正确选项 A、C');
  assert.match(find('note').textContent,/新版解析/);
  p.onunload();
});

test('解析按源笔记路径渲染，翻题释放组件，过期回调不覆盖新内容，渲染失败保留原文',async()=>{
  const file={path:'题库/推导.md'},calls=[],owners=[];
  class Component{
    constructor(){owners.push(this);this.unloaded=0}
    load(){this.loaded=true}
    unload(){this.unloaded++}
  }
  const MarkdownRenderer={render(app,text,host,path,owner){
    assert.equal(owner.loaded,true);
    return new Promise((resolve,reject)=>calls.push({text,host,path,resolve,reject}));
  }};
  const P=getPlugin({Component,MarkdownRenderer}),p=new P({getMarkdownFiles:()=>[file],
    cachedRead:async()=> '题甲？\nA 对\nB 错\n答案：A\n解析：**原理**与 [[笔记]]\n题乙？\nA 对\nB 错\n答案：B\n解析：$1+1=2$'});
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl;
  el.key('ArrowRight');assert.equal(calls.length,0);el.key(' ');
  el.key('1');el.key(' ');assert.equal(calls[0].path,file.path);
  assert.equal(calls[0].text,'**原理**与 [[笔记]]');
  el.key(' ');assert.equal(owners[0].unloaded,1);
  calls[0].resolve();await Promise.resolve();
  assert.equal(el.querySelector('.yp-note'),undefined);
  el.key('5');el.key(' ');calls[1].reject(Error('mock'));await Promise.resolve();
  assert.equal(el.querySelector('.yp-note').textContent,'$1+1=2$');
  el.key('ArrowLeft');calls[2].resolve();await Promise.resolve();
  assert.equal(el.querySelector('.yp-rendered'),calls[2].host);
  p.dialog.close();assert.deepEqual(owners.map(o=>o.unloaded),[1,1,1]);
  p.onunload();
});

test('无解析的题只显示判分和正确选项，不创建空解析区',async()=>{
  const P=getPlugin(),p=new P(vault);
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl;
  el.key('5');el.key(' ');
  assert.ok(el.querySelector('.yp-result'));
  assert.equal(el.querySelector('.yp-explanation'),undefined);
  p.onunload();
});

test('损坏的 quiz 区域在打开空题库时明确提示，不会回退到区域外的完整题',async()=>{
  const P=getPlugin(),p=new P({
    getMarkdownFiles:()=>[{path:'题库/临时.md'}],
    cachedRead:async()=> '应当忽略？\nA 是\nB 否\n答案：A\n<!-- quiz -->\n区域还没写完'
  });
  await p.onload();p.action();await p.dialog.ready;
  assert.match(p.dialog.contentEl.textContent,/临时\.md 第 5 行/);
  assert.match(p.dialog.contentEl.textContent,/缺少 <!-- \/quiz -->/);
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem'),undefined);
  assert.equal(p.writes.length,0);
  p.onunload();
});

test('打包实测题干和选项公式，图片选项支持点击及键盘，重绘复用原图，回看继续渲染',async()=>{
  let loads=0,finished=0;
  const formulas=[];
  const P=getPlugin({
    async loadMathJax(){loads++},
    renderMath(tex,display){formulas.push({tex,display});const n=new Element('mjx');n.textContent=tex;return n},
    async finishRenderMath(){finished++}
  });
  const file={path:'题库/图题.md'},resources=[];
  const p=new P({getMarkdownFiles:()=>[file],
    cachedRead:async()=>['<!-- quiz -->','数出 $n$ 个格子。','![[方格.png|230]]',
      'A. ![灰格|80](../插图/A.png) $x$','B. $$','x + 1','$$','答案：A','解析：核对数量',
      '---','第二题 $y$','A. 甲','B. 乙','答案：B','<!-- /quiz -->'].join('\n'),
    getAbstractFileByPath:path=>({path}),
    getResourcePath:f=>{resources.push(f.path);return 'local://'+f.path}});
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl,find=cls=>el.querySelector('.yp-'+cls);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const images=()=>el.all().filter(e=>e.tag==='img');
  await flush();
  assert.equal(loads,1);
  assert.deepEqual(resources,['题库/方格.png','插图/A.png']);
  assert.deepEqual(formulas,[{tex:'n',display:false},{tex:'x',display:false},{tex:'x + 1',display:true}]);
  assert.equal(finished,3);
  const [first,second]=images();
  assert.equal(first.width,230);assert.equal(second.alt,'灰格');
  first.onload();second.onload();
  find('choice').click();
  assert.equal(find('choice').attrs['aria-pressed'],'true');
  el.key('2');el.key('1');
  assert.equal(images()[0],first);
  assert.equal(images()[1],second);
  el.key(' ');await p.writing;
  assert.equal(find('result').children[0].textContent,'答对了');
  assert.equal(find('note').textContent,'核对数量');
  assert.equal(formulas.length,3);
  assert.equal(resources.length,2);
  assert.equal(JSON.stringify(p.stored).includes('local://'),false);
  el.key('ArrowRight');await flush();
  assert.equal(images().length,0);
  assert.equal(find('math').children[0].textContent,'y');
  el.key('ArrowLeft');await flush();
  assert.equal(find('kind').textContent,'单选题');
  assert.equal(find('math').children[0].textContent,'n');
  assert.equal(images().length,2);
  assert.equal(find('choice').disabled,true);
  assert.equal(loads,1);
  const latest=images()[0];
  p.dialog.close();
  assert.equal(latest.onload,null);
  p.onunload();
});

test('图片加载失败时不把等待算成慢答，也不阻断选择与提交',async()=>{
  const P=getPlugin(),file={path:'题库/缺图.md'};
  const p=new P({getMarkdownFiles:()=>[file],cachedRead:async()=>'图片 ![[不在库里.png]]\nA 甲\nB 乙\n答案：A'});
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl;
  assert.match(el.querySelector('.yp-missing-image').textContent,/不在库里\.png/);
  await new Promise(resolve=>setTimeout(resolve,510));
  el.key('1');el.key(' ');await p.writing;
  assert.equal(el.querySelector('.yp-result').children[0].textContent,'答对了');
  assert.equal(Object.keys(p.stored.models).length,0);
  p.onunload();
});

const groupFile='.obsidian/plugins/yiji-practice/study-groups.json';
const bankKey=path=>'plain:'+encodeURIComponent(path);

test('打包版从 Learn 打开两种格式的旧组合，保留多次作答、草稿与旧存档',async()=>{
  const lab=studyWorkspace();
  const file='题库/章节.md',legacy='易记题库/题目/legacy/q_one.md';
  const raw='离太阳最近的是？\nA. 水星\nB. 金星\n答案：A';
  const source=markdown.replace('离太阳最近的是？','42、离太阳最近的是？');
  lab.addNote(file,raw);lab.addNote(legacy,source);
  const ids=[bankKey(file),'legacy'];
  lab.disk.set(groupFile,JSON.stringify({version:1,groups:[],picks:{ungrouped:ids},combined:true}));
  const a=require('../src/markdown').parseMarkdown(raw,file).questions[0];
  const b=require('../src/bank').parseQuestion(source,legacy);
  const id='collection:'+JSON.stringify([...ids].sort()),slot=id+'/order';
  const old=require('../src/session').practice([{id,questions:[a,b]}]);
  old.choose(1);old.confirm();old.confirm();old.choose(1);
  const stored=structuredClone(old.state);
  const p=await lab.start(stored);
  await p.commands['open-learn']();await nextUpdate();
  assert.equal(lab.find('sv-count').textContent,'1 / 1');
  lab.find('sv-primary').click();await p.dialog.ready;
  const el=p.dialog.contentEl;
  assert.equal(el.querySelector('.yp-stem').textContent,'离太阳最近的是？');
  assert.equal(el.querySelector('.is-picked').querySelector('.yp-option').textContent,'水星');
  assert.equal(p.writes.length,0);
  el.key('ArrowLeft');
  assert.equal(el.querySelector('.is-miss').querySelector('.yp-option').textContent,'金星');
  el.key('ArrowRight');el.key(' ');await p.writing;
  assert.deepEqual(p.stored.beforeMerge[slot],stored.sessions[slot]);
  assert.equal(p.stored.stats[a.id].attempts,2);
  assert.equal(p.stored.stats[a.id].errors,1);
  assert.equal(p.stored.stats[b.id],undefined);
  assert.deepEqual(p.stored.sessions[slot].pages.map(x=>x.result),['wrong','correct']);
  p.dialog.close();lab.find('sv-primary').click();await p.dialog.ready;
  p.dialog.contentEl.key(' ');await p.writing;
  assert.equal(p.stored.stats[a.id].attempts,2);
  assert.equal(p.stored.sessions[slot].round.done,1);
  assert.deepEqual(p.stored.beforeMerge[slot],stored.sessions[slot]);
  p.onunload();
});

test('所有组直接可见，标题拨片只切换本栏，错题只按所在组练习，去重和记录跨重启保留',async()=>{
  const lab=studyWorkspace();
  const raw='行星？\nA. 水星\nB. 月球\n答案：A';
  const a=lab.addNote('题库/总题.md',raw);
  const b=lab.addNote('题库/分章.md',raw+'\n---\n卫星？\nA. 月球\nB. 地球\n答案：A');
  const c=lab.addNote('题库/代数.md','一加一？\nA. 一\nB. 二\n答案：B');
  const ids=[a,b,c].map(n=>bankKey(n.file.path));
  const groups=[{id:'g-science',name:'天文题',ids:ids.slice(0,2)},{id:'g-math',name:'数学题',ids:ids.slice(2)}];
  lab.disk.set(groupFile,JSON.stringify({version:1,groups,picks:{}}));
  const p=await lab.start();
  const counts=()=>rowsOf(lab).map(r=>r.querySelector('.sv-count').textContent);
  assert.equal(lab.named('选择出题范围'),undefined);
  assert.deepEqual(counts(),['0 / 2','0 / 1']);
  assert.deepEqual(rowsOf(lab).map(r=>r.attrs['aria-label']),['天文题','数学题']);
  practiceRow(lab);await p.dialog.ready;
  p.dialog.contentEl.key('2');p.dialog.contentEl.key(' ');
  p.dialog.close();await p.writing;
  assert.deepEqual(counts(),['1 / 2','0 / 1']);
  mode(lab,'错题本');
  assert.deepEqual(counts(),['1','0']);
  assert.equal(rowsOf(lab)[1].querySelector('.sv-go').disabled,true);
  assert.equal(rowsOf(lab)[1].querySelector('.sv-manage').disabled,undefined);
  assert.equal(lab.find('sv-meter').attrs['aria-valuenow'],'50');
  assert.match(lab.find('sv-meter').title,/错题占比 50%/);
  lab.find('sv-count').click();
  assert.match(p.detailDialog.title,/天文题/);
  assert.ok(p.detailDialog.contentEl.querySelector('.sv-option'));
  assert.equal(rowsOf(lab).length,2);
  p.detailDialog.close();
  practiceRow(lab);await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'行星？');
  assert.equal(p.dialog.request.mode,'wrong');p.dialog.close();
  mode(lab,'选择题');practiceRow(lab,1);await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'一加一？');
  p.dialog.close();await p.groupWrites;await p.writing;
  const stored=structuredClone(p.stored);
  const saved=JSON.parse(lab.disk.get(groupFile));
  assert.equal(saved.scopeGroup,'g-math');
  assert.deepEqual(saved.groups,groups);
  p.onunload();
  const next=await lab.start(stored);
  assert.deepEqual(counts(),['1 / 2','0 / 1']);
  mode(lab,'错题本');assert.deepEqual(counts(),['1','0']);
  next.onunload();
});
test('组内答案冲突需要选来源，处理时保留 Learn 和所有组，确认后按指定来源判分',async()=>{
  const lab=studyWorkspace(),q='一加一？\nA. 一\nB. 二\n答案：';
  lab.addNote('题库/A.md',q+'A');lab.addNote('题库/B.md',q+'B');
  const p=await lab.start();
  groupEdit(lab,p,null,'数学',['题库/A.md','题库/B.md']);
  practiceRow(lab,1);assert.ok(!p.dialog);
  const conflict=p.detailDialog;
  assert.equal(conflict.title,'选择答案来源');
  assert.equal(lab.find('sv-title').textContent,'Rondino');
  assert.equal(rowsOf(lab).length,2);
  const sources=conflict.contentEl.all().filter(n=>n.className==='sv-source');
  assert.equal(sources.length,2);
  sources.find(n=>n.children[0].textContent==='题库/B.md').click();
  await p.dialog.ready;
  p.dialog.contentEl.key('2');p.dialog.contentEl.key(' ');
  assert.equal(p.dialog.contentEl.querySelector('.yp-result').children[0].textContent,'答对了');
  p.dialog.close();await p.writing;await p.groupWrites;
  const saved=JSON.parse(lab.disk.get(groupFile));
  assert.equal(saved.groups.length,2);assert.equal(saved.groups[1].name,'数学');
  assert.equal(JSON.stringify(saved).includes('一加一'),false);
  p.onunload();
});
test('打包版设置齿轮能打开原生设置，个性化和题库偏好分开存放',async()=>{
  const lab=studyWorkspace();
  lab.addNote('题库/测试.md','判断？\nA 对\nB 错\n答案：B');
  const p=await lab.start();
  lab.find('sv-settings').click();await nextUpdate();
  const tab=lab.app.setting.activeTab;
  assert.equal(tab.name,'Rondino');assert.equal(tab.page,'quiz');
  const layout=tab.containerEl.all().find(n=>n.attrs['aria-label']==='选项快捷键');
  assert.equal(layout.attrs.role,'radiogroup');
  assert.deepEqual(layout.children.map(b=>b.textContent),['1234','QWER','ASDF']);
  layout.children[1].click();await p.groupWrites;
  assert.equal(layout.children[1].attrs['aria-checked'],'true');
  assert.equal(layout.children[0].attrs['aria-checked'],'false');
  assert.equal(JSON.parse(lab.disk.get(groupFile)).layout,'QWER');
  tab.triggers.get('look').click();assert.equal(tab.page,'look');
  const input=tab.look.all().find(n=>n.type==='color');
  input.value='#4488ff';input.onchange();
  assert.equal(lab.settings.get('study-view:look:v2').color,'#4488ff');
  assert.equal(p.writes.length,0);tab.hide();
  groupEdit(lab,p,0,'键位',['题库/测试.md']);
  lab.find('sv-primary').click();await p.dialog.ready;
  p.dialog.contentEl.key('w');p.dialog.contentEl.key(' ');
  assert.equal(p.dialog.contentEl.querySelector('.yp-result').children[0].textContent,'答对了');
  p.dialog.close();await p.writing;p.onunload();
});
test('极简模式即时生效，旧配置默认关闭，恢复默认不改题组和记录',async()=>{
  const lab=studyWorkspace();
  const key='study-view:look:v2';
  const old={size:22,color:'#4488ff',fontSize:16};
  lab.settings.set(key,old);
  const p=await lab.start(),tab=lab.tabs[0];
  const row=lab.find('sv-group-row'),before=structuredClone(p.study.config);
  assert.equal(lab.root().getAttribute('data-minimal'),'false');
  tab.display();tab.triggers.get('look').click();
  const toggle=tab.look.querySelector('.sv-minimal-switch');
  assert.equal(toggle.checked,false);
  assert.equal(toggle.attrs.role,'switch');
  assert.equal(toggle.attrs['aria-label'],'极简模式');
  toggle.checked=true;toggle.onchange();
  assert.equal(lab.root().getAttribute('data-minimal'),'true');
  assert.equal(lab.find('sv-group-row'),row);
  assert.deepEqual(lab.settings.get(key),{...old,minimal:true});
  assert.deepEqual([...showGroupMenu(lab,row,true).keys()],['重命名','编辑组','删除组']);
  tab.containerEl.all().find(e=>e.attrs['aria-label']==='学习面板 · 恢复默认').click();
  assert.equal(toggle.checked,false);
  assert.equal(lab.root().getAttribute('data-minimal'),'false');
  assert.deepEqual(lab.settings.get(key),{size:19,fontSize:14,color:null});
  assert.deepEqual(p.study.config,before);
  assert.deepEqual(p.writes,[]);
  tab.hide();p.onunload();
});
test('设置页的键盘导航不写进度，快捷键和外观独立保存',async()=>{
  const lab=studyWorkspace(),p=await lab.start();
  const tab=lab.tabs[0];tab.display();
  const field=name=>tab.containerEl.all().find(n=>n.attrs['aria-label']===name);
  const key=(node,target,k)=>node.onkeydown({key:k,target,preventDefault(){},stopPropagation(){}});
  assert.equal(tab.nav.attrs.role,'tablist');
  assert.equal(tab.triggers.get('quiz').attrs['aria-controls'],tab.pages.get('quiz').id);
  assert.equal(tab.triggers.get('quiz').tabIndex,0);
  key(tab.nav,tab.triggers.get('quiz'),'ArrowRight');
  assert.equal(tab.page,'look');assert.equal(tab.pages.get('quiz').hidden,true);
  assert.equal(tab.triggers.get('look').attrs['aria-selected'],'true');
  assert.equal(tab.triggers.get('quiz').tabIndex,-1);
  assert.equal(lab.settings.has('study-view:look:v2'),false);
  const size=field('按钮大小'),font=field('面板字号');
  key(size,size.children[1],'ArrowRight');
  font.children[3].click();
  assert.deepEqual(lab.settings.get('study-view:look:v2'),{size:22,color:null,fontSize:16});
  field('学习面板 · 恢复默认').click();
  assert.deepEqual(lab.settings.get('study-view:look:v2'),{size:19,color:null,fontSize:14});
  key(tab.nav,tab.triggers.get('look'),'Home');
  const mode=field('默认练习模式');
  key(mode,mode.children[0],'End');await p.groupWrites;
  assert.equal(JSON.parse(lab.disk.get(groupFile)).mode,'mix');
  assert.equal(mode.children[2].attrs['aria-checked'],'true');
  assert.equal(p.writes.length,0);
  tab.hide();p.onunload();
});
test('恢复提示只在选择题页出现，长路径可按需展开',async()=>{
  const lab=studyWorkspace();
  lab.disk.set(groupFile,JSON.stringify({version:1,groups:[],picks:{},tips:['keys']}));
  const p=await lab.start();
  p.rules={'课本/目录/第一章.md':true,'课本/目录/第二章.md':false};
  const tab=lab.tabs[0];tab.display();
  const quiz=tab.pages.get('quiz');
  const rules=quiz.querySelector('.sv-pref-rules');
  assert.equal(rules.tag,'details');assert.ok(!rules.open);
  assert.equal(rules.querySelector('.sv-pref-total').textContent,'2');
  const restore=()=>quiz.all().find(n=>n.attrs['aria-label']==='恢复已关闭的选择题提示');
  assert.ok(restore());assert.ok(!tab.look.all().includes(restore()));
  restore().click();await p.groupWrites;
  assert.equal(restore(),undefined);
  assert.deepEqual(JSON.parse(lab.disk.get(groupFile)).tips,[]);
  assert.equal(p.writes.length,0);
  tab.hide();p.onunload();
});
test('不兼容的分组数据保护原件，仍能练习',async()=>{
  const lab=studyWorkspace();
  lab.addNote('题库/01.md','题目？\nA 对\nB 错\n答案：A');
  lab.disk.set(groupFile,'{"version":22}');
  const p=await lab.start();
  assert.equal(p.groupsLocked,true);
  groupEdit(lab,p,0,'临时',['题库/01.md']);
  practiceRow(lab);await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'题目？');
  p.dialog.close();await p.groupWrites;
  assert.equal(lab.disk.get(groupFile),'{"version":22}');p.onunload();
});

if(process.env.STUDY_DEMO_VAULT){
  test('只读验收样本，合并版在模拟工作区启动，3+2 道选择、2 道背诵、共用设置与抽背跳转',async()=>{
    const lab=studyWorkspace(),w=lab.w;
    const read=relative=>fs.readFileSync(path.join(process.env.STUDY_DEMO_VAULT,relative),'utf8');
    const first='题库/01 图形与公式.md',second='题库/02 自动识别.md';
    const original=read(first);
    const a=lab.addNote(first,original),b=lab.addNote(second,read(second));
    const config=JSON.parse(read('.obsidian/plugins/xigai-mirror/data.json'));
    const notices=[],mod={exports:{}};
    vm.compileFunction(fs.readFileSync(path.join(release,'main.js'),'utf8'),['module','require','MutationObserver'])(mod,id=>{
      assert.equal(id,'obsidian');
      return {Plugin:class{},Modal,ItemView:FakeItemView,PluginSettingTab:FakeSettings,getLanguage:()=>'zh',
        Notice:class{constructor(msg){notices.push(msg)}}};
    },class{disconnect(){}observe(){}});
    const docs=new Element();docs.ownerDocument.querySelectorAll=()=>[];
    w.containerEl=docs;
    const all=w.getLeavesOfType('markdown'),leaf=all[0];
    lab.app.vault.getAbstractFileByPath=path=>all.find(l=>l.view.file.path===path)?.view.file;
    w.getMostRecentLeaf=()=>leaf;w.setActiveLeaf=item=>{w.activeLeaf=item};
    leaf.getViewState=()=>({state:{mode:'source',source:true}});
    Object.assign(leaf.view,{getViewType:()=>'markdown',getViewData:()=>original,
      setEphemeralState:({line})=>{w.jumped=line},editor:{setCursor(){},scrollIntoView(){}}});
    const peer=lab.wire(new mod.exports(),'xigai-mirror');
    Object.assign(peer,{async loadData(){return structuredClone(config)},async saveData(s){this.localCopy=s},
      registerDomEvent(){}});
    lab.disk.set('.obsidian/plugins/xigai-mirror/quiz',null);
    await peer.onload();
    const quiz=peer.quiz;await nextUpdate();
    assert.equal(lab.ribbons.length,1);assert.equal(lab.panes.length,1);
    groupEdit(lab,quiz,0,'天文',[first]);
    assert.equal(lab.find('sv-quiz').querySelector('.sv-count').textContent,'0 / 3');
    assert.equal(peer.stats(peer.items.filter(c=>c.members.includes(1))).n,2);
    assert.ok(lab.named('随机抽背'));assert.ok(lab.named('开始练习'));
    lab.named('随机抽背').click();await nextUpdate();
    assert.ok(original.split('\n')[w.jumped]?.startsWith('### '),JSON.stringify(notices));
    lab.focus(b);assert.equal(lab.find('sv-quiz').querySelector('.sv-count').textContent,'0 / 3');
    lab.focus(a);lab.named('开始练习').click();await quiz.dialog.ready;
    const body=quiz.dialog.contentEl;
    assert.ok(body.querySelector('.yp-stem'));assert.equal(body.querySelector('.yp-choices').children.length,4);
    quiz.dialog.close();
    groupEdit(lab,quiz,0,'天文',[first,second]);
    assert.equal(lab.find('sv-quiz').querySelector('.sv-count').textContent,'0 / 5');
    const tab=lab.tabs[0];
    tab.display();
    assert.deepEqual([...tab.triggers.keys()],['quiz','recall','look']);
    assert.ok(tab.containerEl.querySelector('.sv-options-quiz'));
    assert.ok(tab.containerEl.querySelector('.xr-settings-page'));
    assert.ok(tab.look.querySelector('.xr-look-prefs'));
    tab.hide();
    assert.equal(lab.disk.has('.obsidian/plugins/xigai-mirror/quiz/data.json'),false);assert.equal(read(first),original);
    peer.onunload();
  });
}

test('从独立浮窗移到右侧栏，关闭后沿用位置，手动关闭窗格仍能从左栏恢复',async()=>{
  const lab=studyWorkspace();
  lab.addNote('题库/练习.md','选择？\nA 是\nB 否\n答案：A');
  lab.settings.set('study-view:position:v2',{side:'window'});
  const p=await lab.start(),w=lab.w;
  assert.equal(w.requestedSize.width,360);
  lab.find('sv-move').click();
  assert.deepEqual([...w.menu.keys()],['独立浮窗','文件列表下方','右侧栏','笔记下方']);
  w.menu.get('右侧栏')();await nextUpdate();
  assert.equal(lab.panes.length,1);assert.equal(lab.panes[0].getRoot(),w.rightSplit);
  assert.equal(lab.settings.get('study-view:position:v2').side,'right');
  lab.ribbons[0].click();await nextUpdate();assert.equal(lab.panes.length,0);
  lab.ribbons[0].click();await nextUpdate();
  assert.equal(lab.panes[0].getRoot(),w.rightSplit);assert.ok(lab.named('开始练习'));
  lab.panes[0].detach();await new Promise(resolve=>setTimeout(resolve,125));
  assert.equal(p.study.visible,false);assert.equal(lab.ribbons.length,1);
  lab.ribbons[0].click();await nextUpdate();
  assert.equal(lab.panes.length,1);assert.equal(lab.panes[0].getRoot(),w.rightSplit);
  p.onunload();
});
test('宿主不允许弹出窗口时，学习区仍能从左侧打开',async()=>{
  const lab=studyWorkspace();
  lab.settings.set('study-view:position:v2',{side:'window'});
  lab.w.openPopoutLeaf=()=>{throw Error('disabled')};
  const p=await lab.start();
  assert.equal(lab.panes.length,1);assert.equal(lab.panes[0].getRoot(),lab.w.leftSplit);
  assert.equal(lab.ribbons.length,1);assert.ok(lab.find('sv-import'));
  p.onunload();
});

test('左上点 Rounds 标志用于 Learn、页签和个性化预览，保留用户颜色及尺寸',async()=>{
  const icons=iconLibrary(),lab=studyWorkspace(icons.api);
  const saved={color:'#a24744',size:22,fontSize:16};
  lab.settings.set('study-view:look:v2',saved);
  lab.addNote('题库/甲.md','选择？\nA 是\nB 否\n答案：A');
  const p=await lab.start(),id='rounds-learn-mark';
  assert.equal(icons.marks.size,2);
  const svg=icons.marks.get(id);
  const pen=icons.marks.get('rounds-group-edit');
  assert.match(pen,/M3 4\.5h16M3 10\.5h9/);
  lab.find('sv-group-row').oncontextmenu({preventDefault(){},stopPropagation(){}});
  assert.deepEqual([...lab.w.menuIcons.values()],['pencil','rounds-group-edit','trash-2']);
  assert.ok(svg.includes('class="sv-rounds-mark"'));
  assert.ok(svg.includes('scale(4.166666667)'));
  assert.ok(svg.includes('cx="5.45" cy="5.4" r="1.64"'));
  assert.ok(svg.includes('M2.75 11.15 A9.3 9.3 0 1 0 11.33 2.72'));
  assert.ok(svg.includes('stroke="currentColor"'));
  assert.equal(lab.ribbons[0].icon,id);
  assert.equal(lab.panes[0].view.getIcon(),id);
  const tab=lab.tabs[0];assert.equal(tab.icon,id);
  tab.display();tab.triggers.get('look').click();
  assert.equal(tab.look.querySelector('.sv-preview').children[0].icon,id);
  assert.deepEqual(lab.settings.get('study-view:look:v2'),saved);
  assert.equal(p.writes.length,0);
  tab.hide();p.onunload();
  assert.equal(icons.marks.size,0);assert.deepEqual(icons.removed,[id,'rounds-group-edit']);
});
test('图标库不可用时使用原生入口，仍可打开 Learn',async()=>{
  const lab=studyWorkspace({addIcon(){throw Error('unsupported')}});
  const p=await lab.start();
  assert.equal(lab.ribbons[0].icon,'book-open-check');
  lab.find('sv-group-row').oncontextmenu({preventDefault(){},stopPropagation(){}});
  assert.equal(lab.w.menuIcons.get('编辑组'),'pencil');
  await p.commands['open-learn']();
  assert.equal(lab.panes.length,1);
  p.onunload();
});
test('移动学习区只移交原生标题栏，不装饰工作区的外边界',async()=>{
  const lab=studyWorkspace(),quiz=await lab.start(),leaf=lab.panes[0],v=leaf.view;
  const tabs=()=>{
    const group=new Element(),bar=new Element(),button=new Element(),inner=new Element();
    group.querySelector=s=>s.endsWith('.workspace-tab-header-container')?bar:null;
    bar.querySelectorAll=()=>[button];bar.getClientRects=()=>[{}];
    button.querySelector=()=>inner;inner.querySelector=()=>new Element('svg');
    return {group,bar};
  };
  const a=tabs(),b=tabs();
  let parent=a;
  v.containerEl.closest=selector=>selector==='.workspace-tabs'?parent.group:null;
  v.onResize();
  assert.equal(v.head.hidden,true);assert.equal(v.tools.parentElement,a.bar);
  assert.equal(v.caption.textContent,'Rondino');assert.ok(!a.group.className);
  v.contentEl.clientWidth=250;v.onResize();
  assert.equal(v.caption.textContent,'Rondino');
  assert.equal(v.caption.textContent,v.getDisplayText());
  parent=b;lab.w.trigger('layout-change');
  assert.equal(v.tools.parentElement,b.bar);assert.ok(!b.group.className);
  assert.equal(v.caption.textContent,'Rondino');
  v.contentEl.clientWidth=360;v.onResize();
  assert.equal(v.caption.textContent,'Rondino');
  mode(lab,'错题本');
  assert.equal(v.head.hidden,true);assert.equal(v.tools.parentElement,b.bar);
  mode(lab,'选择题');assert.equal(v.tools.parentElement,b.bar);
  leaf.parent.children.push({});lab.w.trigger('layout-change');
  assert.equal(v.head.hidden,false);assert.equal(v.tools.parentElement,v.head);
  quiz.onunload();
});
test('Learn 图标跟随侧栏折叠和活动页签，点灰底入口会唤回原面板',async()=>{
  const lab=studyWorkspace(),quiz=await lab.start();
  const leaf=lab.panes[0],root=leaf.getRoot(),group=leaf.parent;
  const state=()=>quiz.ribbon.attrs['aria-expanded'];
  assert.equal(state(),'true');
  root.collapsed=true;lab.w.trigger('layout-change');
  assert.equal(state(),'false');
  assert.equal(quiz.ribbon.attrs['aria-label'],'打开 Rondino');
  lab.w.revealed=null;quiz.ribbon.click();await nextUpdate();
  assert.equal(lab.w.revealed,leaf);
  assert.equal(quiz.study.visible,true);
  root.collapsed=false;group.activeLeaf={};lab.w.trigger('active-leaf-change');
  assert.equal(state(),'false');
  group.activeLeaf=leaf;lab.w.trigger('active-leaf-change');
  assert.equal(state(),'true');
  assert.equal(quiz.ribbon.attrs['aria-label'],'收起 Rondino');
  assert.equal(lab.panes.length,1);assert.deepEqual(lab.writes,[]);
  quiz.onunload();
});
test('搜索 Learn 打开或唤回原面板，不重复创建、不关闭作答、不重置当前页面',async()=>{
  const lab=studyWorkspace();
  lab.settings.set('study-view:visible:v1',false);
  lab.addNote('题库/甲.md','选择？\nA 是\nB 否\n答案：A');
  const quiz=await lab.start();
  assert.equal(lab.panes.length,0);
  const commands=[...lab.palette.values()].filter(c=>c.name.toLowerCase().includes('learn'));
  assert.equal(commands.length,1);
  const open=commands[0].callback;
  await Promise.all([open(),open(),open()]);
  assert.equal(lab.panes.length,1);
  const leaf=lab.panes[0];
  assert.equal(leaf.view.getDisplayText(),'Rondino');
  assert.equal(lab.find('sv-title').textContent,'Rondino');
  assert.equal(quiz.ribbon.label,'Rondino');assert.equal(quiz.ribbon.icon,'book-open-check');
  assert.ok(!quiz.ribbon.all().some(node=>node.textContent==='Rondino'));
  let focused=0;
  leaf.view.containerEl.ownerDocument={defaultView:{focus(){focused++}}};
  groupEdit(lab,quiz,0,'组一',['题库/甲.md']);mode(lab,'错题本');lab.w.revealed=null;
  await open();assert.equal(focused,1);assert.equal(lab.w.revealed,leaf);
  assert.equal(lab.find('sv-title').textContent,'Rondino');assert.equal(lab.named('错题本').attrs['aria-checked'],'true');
  mode(lab,'选择题');lab.named('开始练习').click();await quiz.dialog.ready;
  const modal=quiz.dialog;modal.contentEl.key('2');
  assert.equal(modal.modalEl.getAttribute('aria-label'),'Rondino · 选择题');
  await open();assert.equal(quiz.dialog,modal);
  assert.equal(modal.contentEl.querySelector('.yp-choices').children[1].attrs['aria-pressed'],'true');
  assert.deepEqual(lab.writes,[true]);assert.equal(lab.panes.length,1);
  modal.close();await quiz.writing;quiz.ribbon.click();await nextUpdate();
  assert.equal(lab.panes.length,0);assert.deepEqual(lab.writes,[true,false]);
  quiz.onunload();await open();
  assert.equal(lab.panes.length,0);
});
test('Rondino 同时提供选择题和背诵，沿用原有背诵插件 ID',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(release,'manifest.json'),'utf8'));
  assert.equal(manifest.name,'Rondino');
  assert.equal(require('../src/brand').productName,manifest.name);
  for(const file of ['README.md','README.zh-CN.md']){
    const firstLine=fs.readFileSync(path.join(__dirname,'..',file),'utf8').split(/\r?\n/,1)[0];
    assert.equal(firstLine,'# '+manifest.name);
  }
  assert.equal(manifest.id,'xigai-mirror');
  assert.equal(manifest.author,'Ezra-Wan');
  assert.match(manifest.description,/单选.*多选.*错题/);
  assert.doesNotMatch(manifest.description,/Obsidian|Learn|[\r\n]/i);
});

test('发布包不注册教程，不依赖示例题库，版本与最低兼容版本一致',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(release,'manifest.json'),'utf8'));
  const versions=JSON.parse(fs.readFileSync(path.join(__dirname,'../versions.json'),'utf8'));
  assert.equal(versions[manifest.version],manifest.minAppVersion);
  assert.doesNotMatch(fs.readFileSync(path.join(release,'main.js'),'utf8'),/quiz-rounds-guide|mountRoundsGuide|registerQuizGuide|行星小测/);
  assert.doesNotMatch(fs.readFileSync(path.join(release,'styles.css'),'utf8'),/rounds-tutor|rounds-lesson/);
});
test('导入模板区分选择题、代码与大题',()=>{
  const skill=fs.readFileSync(path.join(release,'SKILL.md'),'utf8').replaceAll('\r\n','\n');
  assert.equal(skill,fs.readFileSync(path.join(__dirname,'../SKILL.md'),'utf8').replaceAll('\r\n','\n'));
  const source=skill.match(/\x60{4}markdown\n([\s\S]*?)\n\x60{4}/)[1];
  const {questions,skipped}=require('../src/markdown').parseMarkdown(source);
  assert.equal(skipped,0);
  assert.equal(questions.length,2);
  assert.equal(questions[0].options[0],'---');
  assert.deepEqual(questions.map(q=>q.correct),[[0],[0,2]]);
  assert.match(questions[1].stem,/\n---\n\*\*\*\n/);
});

test('提示词按需复制，遵守范围和同名冲突，剪贴板失败时提供替代办法',async()=>{
  const notices=[],lab=studyWorkspace({Notice:class{constructor(msg){notices.push(msg)}}});
  const copied=[],doc=new Element();
  lab.w.containerEl=doc;
  const clipboard={writeText:async txt=>copied.push(txt)};
  doc.ownerDocument.defaultView={...fakeWindow,navigator:{clipboard}};
  lab.addNote('题库/私人日记.md','绝不能复制这道题\nA. 甲\nB. 乙\n答案：B');
  const plugin=await lab.start();
  const tab=lab.tabs[0];tab.display();
  const control=tab.containerEl.querySelector('.sv-copy-import');
  assert.equal(control.textContent,'复制 AI 题库导入提示词');
  assert.equal(copied.length,0);
  const writes=plugin.writes.length;
  control.click();await nextUpdate();
  assert.match(copied[0],/题库\/导入\.md/);
  assert.match(copied[0],/制表符/);assert.match(copied[0],/node main\.js --check-quiz /);
  assert.doesNotMatch(copied[0],/node main\.js --check /);
  assert.match(copied[0],/复制识别结果/);assert.match(copied[0],/不能看到答案/);
  assert.match(copied[0],/<!-- quiz -->/);
  assert.doesNotMatch(copied[0],/背诵|私人日记|绝不能复制|data\.json/);
  assert.match(notices.at(-1),/原文件/);
  plugin.rules['题库']=false;
  await plugin.commands['copy-ai-import']();
  assert.match(copied[1],/导入\.题库\.md/);
  lab.app.vault.getAbstractFileByPath=f=>f==='导入.题库.md'?{}:null;
  await plugin.commands['copy-ai-import']();
  assert.match(copied[2],/加入学习范围/);
  assert.doesNotMatch(copied[2],/导入\.题库\.md/);
  clipboard.writeText=async()=>{throw Error('unavailable')};
  await plugin.commands['copy-ai-import']();
  assert.match(notices.at(-1),/SKILL\.md/);
  assert.equal(plugin.writes.length,writes);
  plugin.onunload();
});

async function optionRound(source,layout){
  const P=getPlugin(),file={path:'题库/题库字母.md'};
  const p=new P({getMarkdownFiles:()=>[file],cachedRead:async()=>source});
  p.stored={version:1,stats:{},sessions:{},layout};
  await loadConfigured(p);
  const open=async()=>{p.action();await p.dialog.ready};
  await open();
  const find=name=>p.dialog.contentEl.querySelector('.yp-'+name);
  const choices=()=>find('choices').children;
  const labels=()=>choices().map(b=>b.querySelector('.yp-letter').textContent).join('');
  const pressed=()=>choices().filter(b=>b.attrs['aria-pressed']==='true').map(b=>b.querySelector('.yp-letter').textContent).join('');
  const key=k=>p.dialog.contentEl.key(k);
  return {p,open,find,choices,labels,pressed,key};
}
function alphabetQuestion(n,answer){
  const lines=Array.from({length:n},(_,i)=>String.fromCharCode(65+i)+'. '+(i+1));
  return ['<!-- quiz -->','Q：从下列 '+n+' 项中选择',...lines,'答案：'+answer,'<!-- /quiz -->'].join('\n');
}

test('第 8 项是 H，第 11 项是 K，换键位和重开草稿不改变判分与回看字母',async()=>{
  const {p,open,find,choices,labels,pressed,key}=await optionRound(alphabetQuestion(11,'K'),'ASDF');
  const letters='ABCDEFGHIJK';
  assert.equal(labels(),letters);
  assert.ok(!find('hint'));
  assert.equal(find('forget').children.length,1);
  assert.ok(!p.dialog.contentEl.all().some(n=>n.tag==='kbd'||n.textContent==='ASDF'));
  assert.equal(find('action').attrs['aria-keyshortcuts'],'Space');
  assert.equal(key('k'),false);
  assert.equal(key('h'),false);
  assert.equal(pressed(),'');
  assert.equal(find('forget').attrs['aria-pressed'],'false');
  choices()[7].click();
  find('keys').click();
  find('presets').children.find(el=>el.textContent==='QWER').click();
  assert.equal(labels(),letters);assert.equal(pressed(),'H');
  assert.ok(!find('hint'));
  find('link').click();
  p.dialog.close();await p.writing;await open();
  assert.equal(pressed(),'H');
  assert.equal(key('y'),false);
  key(' ');
  assert.equal(find('yours').textContent,'你选了 H');
  assert.equal(find('result').children[2].textContent,'正确选项 K');
  assert.equal(labels(),letters);
  key(' ');find('review').click();
  assert.equal(find('yours').textContent,'你选了 H');
  assert.equal(find('result').children[2].textContent,'正确选项 K');
  assert.equal(pressed(),'H');assert.equal(labels(),letters);
  assert.equal(key('k'),false);
  p.onunload();await p.writing;
});

test('同一选项的字母不随键位变化，前五项可以按键，后续选项只点选',async()=>{
  for(const [layout,row,unused] of [['1234','12345','67890/'],['QWER','QWERT','YUIOP/'],['ASDF','ASDFG','HJKL;/']]){
    for(const n of [2,4,5,6,9,10,11,17,26]){
      const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0,n);
      const last=letters.at(-1);
      for(const multiple of [false,true]){
        const answer=(multiple?'A':'')+last;
        const {p,find,choices,labels,pressed,key}=await optionRound(alphabetQuestion(n,answer),layout);
        try{
          assert.equal(labels(),letters);
          for(const k of unused)assert.equal(key(k.toLowerCase()),false,layout+' / '+n+' / '+k);
          assert.equal(pressed(),'');assert.equal(find('forget').attrs['aria-pressed'],'false');
          for(let i=0;i<Math.min(n,5);i++){
            const k=row[i].toLowerCase();
            assert.equal(key(k),true);
            assert.equal(pressed(),letters[i]);
            if(multiple){key(k);assert.equal(pressed(),'')}
          }
          if(n<5)key(row[4].toLowerCase());else find('forget').click();
          assert.equal(pressed(),'');assert.equal(find('forget').attrs['aria-pressed'],'true');
          if(multiple)key(row[0].toLowerCase());
          if(n<=5)key(row[n-1].toLowerCase());else choices()[n-1].click();
          assert.equal(pressed(),answer);
          assert.equal(find('forget').attrs['aria-pressed'],'false');
          if(multiple){choices()[n-1].click();assert.equal(pressed(),'A');choices()[n-1].click()}
          find('action').click();
          assert.equal(find('result').children[0].textContent,'答对了');
          assert.equal(labels(),letters);
        }finally{p.onunload();await p.writing}
      }
    }
  }
});

test('按住空格期间可以鼠标补选靠后的选项，反选后只记一次漏选',async()=>{
  const {p,find,choices,pressed,key}=await optionRound(alphabetQuestion(26,'AEZ'),'ASDF');
  const el=p.dialog.contentEl;
  key('a');el.down(' ');key('g');choices()[25].click();assert.equal(pressed(),'AEZ');
  choices()[25].click();assert.equal(pressed(),'AE');el.up(' ');el.up(' ');
  assert.equal(find('result').children[0].textContent,'漏选了');
  assert.equal(find('yours').textContent,'你选了 A、E');
  assert.equal(find('result').children[2].textContent,'正确选项 A、E、Z');
  await p.writing;
  assert.equal(Object.values(p.stored.stats)[0].attempts,1);
  p.onunload();
});

test('保留原文中顺序不同的选项字母，数字键继续按位置选',async()=>{
  const text='<!-- quiz -->\nQ：选乙\nB. 乙\nA. 甲\nC. 丙\n答案：B\n<!-- /quiz -->';
  const {p,labels,key,find,pressed}=await optionRound(text,'1234');
  assert.equal(labels(),'BAC');
  key('2');assert.equal(pressed(),'A');key(' ');
  assert.equal(find('result').children[2].textContent,'正确选项 B');
  p.onunload();await p.writing;
});

async function keyboardRound(layout='1234'){
  const P=getPlugin(),text='<!-- quiz -->\nQ：多选\nA. 甲\nB. 乙\nC. 丙\nD. 丁\n答案：AB\n---\nQ：单选\nA. 对\nB. 错\n答案：B\n<!-- /quiz -->';
  const p=new P({getMarkdownFiles:()=>[{path:'题库/按键.md'}],cachedRead:async()=>text});
  p.stored={version:1,stats:{},sessions:{},layout};
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl;
  return {p,el,attempts:()=>Object.values(p.latest?.stats||{}).reduce((n,s)=>n+s.attempts,0),
    result:()=>el.querySelector('.yp-result')?.children[0]?.textContent};
}

test('三个键的按下顺序都能补选，松开空格只交一次，长按不跳题',async()=>{
  for(const layout of ['1234','QWER','ASDF']){
    const [a,b]=layout.toLowerCase();
    for(const inputs of [[a,b,' '],[b,a,' '],[a,' ',b],[b,' ',a],[' ',a,b],[' ',b,a]]){
      const {p,el,attempts,result}=await keyboardRound(layout);
      for(const k of inputs){el.down(k);el.down(k,{repeat:true})}
      el.down(b); // A second keydown without release must not toggle b off.
      assert.equal(result(),undefined);assert.equal(attempts(),0);
      el.up(' ');assert.equal(result(),'答对了');assert.equal(attempts(),1);
      el.down(' ',{repeat:true});el.up(' ');el.up(' ');
      assert.equal(result(),'答对了');assert.equal(attempts(),1);
      el.up(a);el.up(b);el.down(' ');assert.equal(result(),'答对了');
      el.up(' ');assert.equal(el.querySelector('.yp-stem').textContent,'单选');
      el.down(a);el.down(' ');el.down(b);el.up(b);el.up(a);el.up(' ');
      assert.equal(result(),'答对了');assert.equal(attempts(),2);
      p.dialog.close();await p.writing;
      assert.equal(Object.values(p.stored.stats).length,2);
      assert.equal(el.events.keyup,undefined);
      p.onunload();
    }
  }
});

test('空格按住期间可反选和切换不知道，空选不交，漏选按实际作答判分',async()=>{
  const {p,el,attempts,result}=await keyboardRound();
  el.down(' ');el.key('2');el.key('2');el.up(' ');
  assert.equal(attempts(),0);
  el.down(' ');el.key('5');el.key('1');el.up(' ');
  assert.equal(result(),'漏选了');assert.equal(attempts(),1);
  el.key(' ');el.down(' ');el.key('1');el.key('5');el.up(' ');
  assert.equal(result(),'记一下');assert.equal(attempts(),2);
  p.onunload();await p.writing;
});

test('系统组合键、输入法、切窗、翻题和鼠标提交取消待交的空格，保留已选项',async()=>{
  const {p,el,attempts,result}=await keyboardRound();
  el.key('1');
  for(const mod of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{keyCode:229},{defaultPrevented:true}]){
    assert.equal(el.key('2',mod),false);
    assert.equal(el.down(' ',mod),false);el.up(' ');
    el.down(' ');el.down('Control',mod);el.up(' ');
    el.down(' ');el.up(' ',mod);
    assert.equal(attempts(),0);
  }
  el.down(' ');el.events.compositionstart();el.up(' ');
  el.down(' ');el.events.focusout({relatedTarget:new Element()});el.up(' ');
  el.down(' ');el.key('ArrowRight');el.key('ArrowLeft');el.up(' ');
  el.down(' ');el.key('Tab');el.up(' ');
  el.down(' ');el.ownerDocument.hidden=true;el.up(' ');el.ownerDocument.hidden=false;
  assert.equal(attempts(),0);
  assert.equal(el.querySelector('.yp-choices').children[0].attrs['aria-pressed'],'true');
  el.down(' ');el.key('2');el.querySelector('.yp-action').click();el.up(' ');
  assert.equal(result(),'答对了');assert.equal(attempts(),1);
  el.down(' ');p.dialog.close();el.up(' ');p.action();await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-result').children[0].textContent,'答对了');
  p.onunload();await p.writing;
});

test('同题干有不同答案时错题模式先核对来源，独立组的历史不被另一份覆盖',async()=>{
  const lab=studyWorkspace(),text='同一题？\nA. 甲\nB. 乙\n答案：';
  lab.addNote('题库/A.md',text+'A');lab.addNote('题库/B.md',text+'B');
  const p=await lab.start();
  groupEdit(lab,p,0,'A组',['题库/A.md']);
  practiceRow(lab);await p.dialog.ready;
  p.dialog.contentEl.key('2');p.dialog.contentEl.key(' ');
  p.dialog.close();await p.writing;
  const stats=structuredClone(p.stored.stats);
  groupEdit(lab,p,null,'合并',['题库/A.md','题库/B.md']);
  mode(lab,'错题本');rowsOf(lab)[1].querySelector('.sv-count').click();
  const resolve=p.detailDialog.contentEl.querySelector('.sv-warning');
  assert.ok(resolve);resolve.click();
  p.detailDialog.contentEl.all().find(n=>n.className==='sv-source'&&n.children[0].textContent==='题库/B.md').click();
  assert.equal(p.detailDialog.contentEl.querySelector('.sv-muted').textContent,'暂无错题');
  p.detailDialog.close();
  assert.deepEqual(p.stored.stats,stats);
  assert.equal(lab.find('sv-count').textContent,'1');
  p.onunload();
});

test('Learn 将新浮窗恢复到上次的内容区宽高，收起后释放旧窗口事件',async()=>{
  const made=[];
  class Popout extends FakeItemView{
    constructor(leaf){
      super(leaf);
      const listeners=new Map();
      const win={innerWidth:600,innerHeight:602,screenX:80,screenY:42,
        screen:{availLeft:0,availTop:0,availWidth:1600,availHeight:960},
        resizeTo(w,h){this.innerWidth=w;this.innerHeight=h;listeners.get('resize')?.()},
        moveTo(x,y){this.screenX=x;this.screenY=y},
        addEventListener(k,v){listeners.set(k,v)},removeEventListener(k){listeners.delete(k)},listeners};
      this.containerEl.ownerDocument={defaultView:win};made.push(win);
    }
  }
  const lab=studyWorkspace({ItemView:Popout});
  lab.settings.set('study-view:position:v2',{side:'window'});
  const p=await lab.start();
  const pause=()=>new Promise(resolve=>setTimeout(resolve,315));
  await pause();
  assert.deepEqual([made[0].innerWidth,made[0].innerHeight],[360,170]);
  made[0].moveTo(210,190);made[0].resizeTo(450,350);
  await pause();
  lab.ribbons[0].click();await nextUpdate();
  assert.equal(made[0].listeners.size,0);
  lab.ribbons[0].click();await pause();
  assert.deepEqual([made[1].innerWidth,made[1].innerHeight,made[1].screenX,made[1].screenY],[450,350,210,190]);
  p.onunload();
  assert.equal(made[1].listeners.size,0);
});

test('导入时先预览，保留原件和同名文件，双击只创建一份新题库',async()=>{
  const lab=studyWorkspace();
  const original=lab.addNote('题库/讲义.md','原件');
  const source='<!-- quiz -->\nQ：正三角形有几条边？\nA. 两条\nB. 三条\n答案：B\n<!-- /quiz -->';
  const v=lab.app.vault,created=[];
  const folder={path:'题库',children:[original.file]};
  v.getAbstractFileByPath=path=>path==='题库'?folder:v.getMarkdownFiles().find(f=>f.path===path);
  v.create=async(path,text)=>{
    assert.equal(v.getAbstractFileByPath(path),undefined);
    created.push([path,text]);await nextUpdate();
    return lab.addNote(path,text).file;
  };
  const p=await lab.start();
  await p.commands['import-questions']();
  lab.find('sv-import-paste').click();
  lab.find('sv-name').value='../讲义.md';lab.find('sv-paste').value=source;
  lab.find('sv-import-check').click();
  assert.equal(lab.find('sv-tool-file').textContent,'题库/讲义 (2).md');
  assert.deepEqual(created,[]);
  lab.find('sv-import-confirm').click();lab.find('sv-import-confirm').click();
  await nextUpdate();await nextUpdate();await nextUpdate();
  assert.deepEqual(created,[['题库/讲义 (2).md',source]]);
  assert.equal(await v.cachedRead(original.file),'原件');
  lab.find('sv-back').click();assert.equal(lab.find('sv-bank-tools'),undefined);
  assert.equal(lab.find('sv-count').textContent,'0 / 0');
  groupEdit(lab,p,0,'导入',['题库/讲义 (2).md']);
  assert.equal(lab.find('sv-count').textContent,'0 / 1');
  p.onunload();
});
test('选择题检查可定位标记以外的选项、题内横线和错误答案，检查不写进度',async()=>{
  const lab=studyWorkspace();
  const lines=['题外','A. 一','B. 二','答案：A','<!-- quiz -->','Q：题内','A. 一','B. 二','答案：C','---','Q：第二道','---','A. 一','B. 二','答案：B','<!-- /quiz -->'];
  const note=lab.addNote('题库/试题.md',lines.join('\n'));
  lab.app.vault.getAbstractFileByPath=path=>path===note.file.path?note.file:null;
  const p=await lab.start();
  await p.commands['check-note']();
  const issues=lab.root().all().filter(x=>x.className?.includes('sv-issue')).map(x=>x.textContent);
  assert.ok(issues.some(v=>v.includes('第 2 行')&&v.includes('标记之外')));
  assert.ok(issues.some(v=>v.includes('第 9 行')&&v.includes('不存在的选项')));
  assert.ok(issues.some(v=>v.includes('第 12 行')&&v.includes('截断')));
  assert.deepEqual(p.writes,[]);
  lab.find('sv-back').click();
  assert.ok(lab.named('关闭格式提示'));
  lab.named('关闭格式提示').click();
  assert.equal(lab.find('sv-file-warning'),undefined);
  p.onunload();
});
test('进度数字的明细只列入选题库，重复题的总数按唯一题目计算',async()=>{
  const lab=studyWorkspace(),source='一样？\nA. 是\nB. 否\n答案：A';
  lab.addNote('题库/一.md',source);
  lab.addNote('题库/二.md',source);
  lab.addNote('题库/三.md','第三份？\nA. 是\nB. 否\n答案：A');
  const v=lab.app.vault;
  v.getAbstractFileByPath=path=>v.getMarkdownFiles().find(f=>f.path===path);
  const p=await lab.start();
  groupEdit(lab,p,0,'一',['题库/一.md']);
  lab.find('sv-count').click();
  assert.equal(lab.root().all().filter(x=>x.className?.includes('sv-inspect-file')).length,1);
  lab.find('sv-back').click();
  groupEdit(lab,p,0,'三篇',['题库/一.md','题库/二.md','题库/三.md']);
  lab.find('sv-count').click();
  assert.match(lab.find('sv-tool-numbers').textContent,/已答 0 \/ 2.*重复 1/);
  assert.equal(lab.root().all().filter(x=>x.className?.includes('sv-inspect-file')).length,3);
  lab.find('sv-back').click();mode(lab,'错题本');assert.equal(lab.find('sv-go').disabled,true);
  p.onunload();
});
test('没有识别到题时可返回修改正文，不会创建文件；预览后同名文件突然出现会重新核对位置',async()=>{
 const lab=studyWorkspace(),v=lab.app.vault;
 const folder={path:'题库',children:[]};let wrote=false;
 v.getAbstractFileByPath=path=>path==='题库'?folder:v.getMarkdownFiles().find(f=>f.path===path);
 v.create=async()=>{wrote=true;throw Error('unexpected create')};
 const p=await lab.start();
 lab.find('sv-import').click();lab.find('sv-import-paste').click();
 lab.find('sv-name').value='补题';lab.find('sv-paste').value='普通文字';lab.find('sv-import-check').click();
 assert.equal(lab.find('sv-import-confirm'),undefined);
 lab.find('sv-back').click();assert.equal(lab.find('sv-paste').value,'普通文字');
 lab.find('sv-paste').value='什么？\nA. 一\nB. 二\n答案：B';
 lab.find('sv-import-check').click();
 lab.addNote('题库/补题.md','刚刚加入的原件');
 lab.find('sv-import-confirm').click();
 assert.equal(lab.find('sv-tool-file').textContent,'题库/补题 (2).md');
 assert.equal(wrote,false);p.onunload();
});

test('从浮窗移到侧栏后，未提交的题库内容和返回入口一起保留',async()=>{
  const lab=studyWorkspace();
  lab.settings.set('study-view:position:v2',{side:'window'});
  const p=await lab.start();
  const v=lab.app.vault;
  v.getAbstractFileByPath=path=>v.getMarkdownFiles().find(f=>f.path===path);
  const source='三角形有几条边？\nA. 二\nB. 三\n答案：B';
  await p.commands['import-questions']();
  lab.find('sv-import-paste').click();
  lab.find('sv-name').value='几何';
  lab.find('sv-paste').value=source;
  lab.find('sv-move').click();
  lab.w.menu.get('右侧栏')();await nextUpdate();
  assert.equal(lab.find('sv-paste').value,source);
  assert.equal(lab.find('sv-name').value,'几何');
  assert.equal(lab.find('sv-back').hidden,false);
  lab.find('sv-import-check').click();
  assert.equal(lab.find('sv-tool-file').textContent,'题库/几何.md');
  lab.find('sv-back').click();
  assert.equal(lab.find('sv-paste').value,source);
  lab.find('sv-back').click();
  lab.find('sv-back').click();
  assert.equal(lab.find('sv-bank-tools'),undefined);
  assert.equal(lab.app.vault.getMarkdownFiles().length,0);
  p.onunload();
});

test('不能按 UTF-8 完整读取的文件不进入导入预览，原文件仍可另存或粘贴',async()=>{
  const lab=studyWorkspace(),p=await lab.start();
  await p.commands['import-questions']();
  const input=lab.find('sv-upload');
  input.files=[{name:'乱码.md',arrayBuffer:async()=>new Uint8Array([0xb0,0xa1]).buffer}];
  await input.onchange();
  assert.match(lab.find('sv-desk-error').textContent,/UTF-8/);
  assert.equal(lab.find('sv-import-confirm'),undefined);
  assert.equal(lab.app.vault.getMarkdownFiles().length,0);
  p.onunload();
});

test('浮窗发起的练习在主窗口挂载整个答题框，键盘也跟着答题框走',async()=>{
  let moved=0,focused=0,overlay;
  class HostModal extends Modal{
    constructor(app){
      super(app);
      this.containerEl=overlay=new Element();
      this.containerEl.append(this.modalEl);this.modalEl.append(this.contentEl);
      this.contentEl.ownerDocument.hasFocus=()=>false;
    }
  }
  const P=getPlugin({Modal:HostModal}),p=new P(vault);
  await loadConfigured(p);
  const doc={...new Element().ownerDocument,hasFocus:()=>true,
    defaultView:{...fakeWindow,focus(){focused++}},
    body:{appendChild(node){moved++;assert.equal(node,overlay);for(const child of node.all())child.ownerDocument=doc}}};
  p.app.workspace={containerEl:{ownerDocument:doc}};
  p.action();await p.dialog.ready;
  const el=p.dialog.contentEl;
  assert.equal(el.ownerDocument,doc);assert.equal(moved,1);assert.equal(focused,1);
  el.key('2');el.key(' ');
  assert.equal(el.querySelector('.yp-result').children[0].textContent,'答对了');
  p.dialog.close();await p.writing;p.onunload();
});

test('复制识别结果只取当前预览，提示词和预览不会自动复制答案或修改文件',async()=>{
  const lab=studyWorkspace(),copied=[];
  lab.w.containerEl=new Element();
  lab.w.containerEl.ownerDocument.defaultView={...fakeWindow,navigator:{clipboard:{writeText:async s=>copied.push(s)}}};
  lab.addNote('题库/私人.md','绝不复制\nA. 一\nB. 二\n答案：A');
  lab.app.vault.getAbstractFileByPath=path=>lab.app.vault.getMarkdownFiles().find(f=>f.path===path);
  const p=await lab.start();
  await p.commands['import-questions']();
  lab.find('sv-import-paste').click();
  lab.find('sv-name').value='外来';
  lab.find('sv-paste').value='<!-- quiz -->\nQ：含答案（B）\nA. 甲\nB. 乙\n答案：B\n解析：参考材料\n<!-- /quiz -->';
  lab.find('sv-import-check').click();await nextUpdate();
  assert.deepEqual(copied,[]);
  lab.find('sv-copy-check').click();await nextUpdate();
  assert.equal(copied.length,1);
  assert.doesNotMatch(copied[0],/私人|绝不复制|外来|stats|session|groupName/);
  const {recognized,reports}=JSON.parse(copied[0]);
  assert.equal(recognized,1);assert.equal(reports.length,1);
  assert.equal(reports[0].warnings[0].line,2);
  assert.deepEqual(reports[0].questions[0].answerText,['乙']);
  assert.equal(reports[0].questions[0].explanation,'参考材料');
  assert.equal(lab.app.vault.getMarkdownFiles().length,1);assert.deepEqual(p.writes,[]);
  p.onunload();
});

function showGroupMenu(lab,line,keyboard=false){
  let prevented=0,stopped=0;
  lab.w.menu=null;
  const event={key:'F10',shiftKey:true,preventDefault(){prevented++},stopPropagation(){stopped++}};
  if(keyboard)line.onkeydown(event);else line.oncontextmenu(event);
  assert.equal(prevented,1);assert.equal(stopped,1);
  return lab.w.menu;
}
test('两组共用笔记只计一次，新建对话框没有预选，搜索、全选、半选与取消只影响当前草稿',async()=>{
  const lab=studyWorkspace(),src='？\nA. 甲\nB. 乙\n答案：A';
  const paths=['甲章','乙章','丙章'].map(name=>lab.addNote('题库/'+name+'.md',name+src).file.path);
  const p=await lab.start();
  groupEdit(lab,p,0,'周一',paths.slice(0,2));await p.groupWrites;
  const saved=lab.disk.get(groupFile);
  lab.named('新建选择题组').click();
  const dialog=p.groupDialog,box=dialog.contentEl;
  assert.equal(box.querySelector('.xr-group-name').value,'');
  assert.equal(box.querySelector('.xr-save').textContent,'创建「组一」');
  const bulk=box.querySelector('.xr-bulk').children[0],search=box.all().find(x=>x.type==='search');
  assert.equal(bulk.checked,false);
  search.value='甲章';search.oninput();
  assert.equal(box.all().filter(x=>x.dataset.note).length,1);
  bulk.checked=true;bulk.onchange();search.value='';search.oninput();
  assert.equal(bulk.indeterminate,true);
  assert.equal(box.all().filter(x=>x.dataset.note&&x.checked).length,1);
  assert.equal(box.all().find(x=>x.dataset.folder).indeterminate,true);
  box.querySelector('.xr-cancel').click();await p.groupWrites;
  assert.equal(lab.disk.get(groupFile),saved);
  groupEdit(lab,p,null,null,paths.slice(1));
  groupEdit(lab,p,null,null,[]);
  await p.groupWrites;
  const state=JSON.parse(lab.disk.get(groupFile));
  assert.deepEqual(state.groups.map(g=>[g.name,g.ids]),[['周一',paths.slice(0,2).map(bankKey)],['组一',paths.slice(1).sort((a,b)=>a.localeCompare(b,'zh',{numeric:true})).map(bankKey)],['组二',[]]]);
  assert.equal(rowsOf(lab).length,3);
  assert.equal(rowsOf(lab)[2].querySelector('.sv-go').disabled,true);
  rowsOf(lab)[2].querySelector('.sv-manage').click();
  assert.ok(p.groupDialog);p.groupDialog.close();
  p.onunload();
});
test('默认组和新组整行右键与 Shift+F10 可管理，重命名、取消、删除均保护笔记及答题记录',async()=>{
  const lab=studyWorkspace();
  const paths=['甲','乙'].map(name=>lab.addNote('题库/'+name+'.md',name+'？\nA. 一\nB. 二\n答案：B').file.path);
  const p=await lab.start();
  const menu=(index=0,key=false)=>showGroupMenu(lab,rowsOf(lab)[index],key);
  assert.deepEqual([...menu().keys()],['重命名','编辑组','删除组']);
  menu().get('编辑组')();saveGroup(p,'原组',paths.slice(0,1));
  practiceRow(lab);await p.dialog.ready;
  p.dialog.contentEl.key('1');p.dialog.contentEl.key(' ');p.dialog.close();await p.writing;
  const stats=structuredClone(p.stored.stats);
  groupEdit(lab,p,null,'期中',paths);
  assert.deepEqual([...menu(1).keys()],['重命名','编辑组','删除组']);
  menu(1,true).get('重命名')();
  assert.ok(!p.groupDialog);
  const input=rowsOf(lab)[1].querySelector('.sv-rename-input');
  const enter=()=>input.onkeydown({key:'Enter',preventDefault(){},stopPropagation(){}});
  input.value='原组';enter();assert.equal(input.attrs['aria-invalid'],'true');
  assert.equal(p.study.config.groups[1].name,'期中');
  input.value='期末';input.oninput();enter();assert.ok(!lab.find('sv-rename-input'));
  assert.equal(rowsOf(lab)[1].attrs['aria-label'],'期末');
  mode(lab,'错题本');assert.deepEqual(rowsOf(lab).map(r=>r.querySelector('.sv-count').textContent),['1','1']);
  menu(1).get('删除组')();p.groupDialog.contentEl.querySelector('.xr-cancel').click();
  assert.equal(rowsOf(lab).length,2);
  menu(1).get('删除组')();p.groupDialog.contentEl.querySelector('.mod-warning').click();await p.groupWrites;
  assert.equal(rowsOf(lab).length,1);
  assert.equal(lab.find('sv-count').textContent,'1');
  assert.deepEqual(p.stored.stats,stats);
  assert.equal(lab.app.vault.getMarkdownFiles().length,2);
  p.onunload();
});
test('错题纯数字，十道错题在 108 道题中占 9.3%，移出后实时缩短且不改变普通进度',async()=>{
  const lab=studyWorkspace();
  const path='题库/百题.md';
  const raw=Array.from({length:108},(_,i)=>'题目字母'+i+'？\nA. 对\nB. 错\n答案：A').join('\n---\n');
  lab.addNote(path,raw);
  const p=await lab.start();
  groupEdit(lab,p,0,'模拟',[path]);
  const q=require('../src/markdown').parseMarkdown(raw,path).questions;
  const stats=Object.fromEntries(q.slice(0,10).map(x=>[x.id,{attempts:1,errors:1,streak:0}]));
  const data={version:1,stats,sessions:{}};
  p.study.update(null,data);
  assert.equal(lab.find('sv-count').textContent,'10 / 108');
  mode(lab,'错题本');assert.equal(lab.find('sv-count').textContent,'10');
  assert.match(lab.find('sv-meter').title,/错题占比 9.3%/);
  assert.equal(lab.find('sv-meter').attrs['aria-valuenow'],'9.3');
  for(let i=0;i<10;i++){
    stats[q[i].id].streak=3;p.study.update(null,data);
    assert.equal(lab.find('sv-count').textContent,String(9-i));
    const width=parseFloat(lab.find('sv-fill').style.width);
    assert.ok(Math.abs(width-(9-i)*100/108)<.001);
  }
  assert.equal(lab.find('sv-go').disabled,true);
  mode(lab,'选择题');assert.equal(lab.find('sv-count').textContent,'10 / 108');
  p.onunload();
});
test('同名笔记用完整路径区分，独立题组标题保留在答题窗口，重复项按内容去重',async()=>{
  const lab=studyWorkspace();
  const paths=['一','二','三'].map(ch=>lab.addNote('题库/'+ch+'/习题.md',ch+'？\nA. 一\nB. 二\n答案：B').file.path);
  const p=await lab.start();groupEdit(lab,p,0,'期末',paths.slice(1));
  assert.equal(lab.find('sv-count').textContent,'0 / 2');
  practiceRow(lab);await p.dialog.ready;
  assert.equal(p.dialog.contentEl.querySelector('.yp-book').textContent,'期末');
  assert.equal(p.dialog.contentEl.querySelector('.yp-stem').textContent,'二？');
  p.dialog.close();await p.writing;p.onunload();
});

test('原来使用单篇模式的用户重启后仍能继续刚选的组',()=>{
  const {preferences}=require('../src/collections');
  const old={version:1,groups:[{id:'g-math',name:'第一章',ids:['math']}],single:'new',combined:false,picks:{}};
  const cfg=preferences(old);
  assert.equal(cfg.groups.length,2);
  const active=cfg.scopeGroup;
  assert.notEqual(active,'g-math');
  const reload=preferences(JSON.parse(JSON.stringify(cfg)));
  assert.equal(reload.scopeGroup,active);
  assert.equal(reload.groups.length,2);
  assert.deepEqual(reload.groups.find(g=>g.id===active).ids,['new']);
});

test('双击或键盘激活只改组名，输入法、失焦及刷新不影响笔记',async()=>{
 const lab=studyWorkspace(),p=await lab.start(),deck=p.study.config.groups[0];
 const row=()=>rowsOf(lab)[0],name=()=>row().querySelector('.sv-bank-pick');
 const field=()=>row().querySelector('.sv-rename-input');
 const event=key=>({key,stopPropagation(){},preventDefault(){}});
 name().click();assert.ok(!p.groupDialog&&!field());
 name().ondblclick(event());assert.equal(field().value,'默认选择题组');
 const first=field();
 first.value='语文';first.oncompositionstart();first.onkeydown(event('Enter'));
 assert.equal(field(),first);assert.equal(deck.name,'默认选择题组');
 first.oncompositionend();first.onkeydown({...event('Enter'),isComposing:true});
 first.onkeydown({...event('Enter'),keyCode:229});first.onkeydown({...event('Enter'),repeat:true});
 assert.equal(field(),first);first.onkeydown(event('Escape'));
 assert.ok(!field()&&!lab.disk.has(groupFile));
 name().onclick({...event('Enter'),detail:0,isTrusted:true});field().value='   ';field().onkeydown(event('Enter'));
 assert.equal(field().attrs['aria-invalid'],'true');field().onblur();
 assert.equal(deck.name,'默认选择题组');
 name().ondblclick(event());field().value='未分组';field().onkeydown(event('Enter'));
 assert.ok(field().title.includes('保留'));field().onkeydown(event('Escape'));
 const before=structuredClone(p.study.config);
 name().ondblclick(event());const input=field();
 input.value='  考前  ';p.study.render();p.study.render();
 assert.equal(field(),input);input.onblur();await nextUpdate();await p.groupWrites;
 assert.ok(!field()&&!p.groupDialog);
 before.groups[0].name='考前';
 assert.deepEqual(JSON.parse(lab.disk.get(groupFile)),before);
 assert.equal(name().querySelector('.sv-label').textContent,'考前');
 assert.ok(row().querySelector('.sv-count').attrs['aria-label'].startsWith('考前'));
 row().querySelector('.sv-manage').click();assert.ok(p.groupDialog);
 assert.equal(p.groupDialog.contentEl.querySelector('.xr-group-name').value,'考前');
 p.groupDialog.close();p.onunload();
});

test('改名后按住编辑按钮时，刷新要等这次点击完成',async()=>{
 const lab=studyWorkspace(),p=await lab.start(),panel=lab.find('sv-quiz');
 const row=rowsOf(lab)[0],pick=row.querySelector('.sv-bank-pick'),edit=row.querySelector('.sv-manage');
 const listeners=new Map(),find=panel.querySelector.bind(panel);
 edit.ownerDocument.defaultView={
  setTimeout,addEventListener:(key,fn)=>listeners.set(key,fn),
  removeEventListener:key=>listeners.delete(key)
 };
 pick.ondblclick({preventDefault(){},stopPropagation(){}});
 const field=row.querySelector('.sv-rename-input');
 assert.equal(field.parentElement.children[0],field);
 field.value='第二章';p.study.render();
 panel.querySelector=s=>s==='button:active'?edit:find(s);
 field.onblur();await nextUpdate();p.study.render();
 assert.equal(row,rowsOf(lab)[0]);
 panel.querySelector=find;
 listeners.get('pointerup')({type:'pointerup'});
 assert.equal(listeners.size,0);
 edit.click();await nextUpdate();
 assert.equal(p.groupDialog.contentEl.querySelector('.xr-group-name').value,'第二章');
 assert.notEqual(row,rowsOf(lab)[0]);
 p.groupDialog.close();p.onunload();
});

test('平板 Learn 忽略桌面浮窗位置，开始练习只收起当前未固定的 Learn 侧栏',async()=>{
  const lab=studyWorkspace();
  lab.app.isMobile=true;
  lab.settings.set('study-view:position:v2',{side:'window'});
  const w=lab.w,drawer=w.leftSplit,left=w.getLeftLeaf,opened=[];
  let collapses=0;
  w.openPopoutLeaf=()=>{throw Error('mobile popout')};
  w.getLeftLeaf=split=>{opened.push(split);return left()};
  drawer.collapse=()=>{collapses++;drawer.collapsed=true};
  drawer.collapsed=false;
  const p=await lab.start();
  try{
    assert.deepEqual(opened,[false]);
    assert.equal(lab.panes.length,1);
    assert.equal(lab.panes[0].getRoot(),drawer);
    assert.ok(lab.find('sv-import'));
    assert.ok(!lab.find('sv-move'));
    assert.equal(lab.settings.get('study-view:position:v2').side,'window');
    drawer.activeTabContentEl={contains:()=>false};
    p.study.returnToNote();
    assert.equal(collapses,0);
    drawer.activeTabContentEl={contains:el=>el===lab.root()};
    drawer.isPinned=true;
    p.study.returnToNote();
    assert.equal(collapses,0);
    drawer.isPinned=false;
    p.study.returnToNote();
    p.study.returnToNote();
    assert.equal(collapses,1);
    assert.equal(p.study.visible,true);
    assert.ok(lab.root());
  }finally{p.onunload()}
});

test('拨片短滑按方向切换，纵向滚动、取消和原地回滑都不切换',async()=>{
  const lab=studyWorkspace();
  lab.app.isMobile=true;
  const p=await lab.start();
  try{
    const rail=lab.find('sv-mode'),options=rail.children.filter(n=>n.tag==='button');
    rail.getBoundingClientRect=()=>({left:0,width:92,top:0,bottom:44});
    const active=()=>options.findIndex(b=>b.getAttribute('aria-checked')==='true');
    function gesture(start,path,{type='touch',cancel=false}={}){
      const data={target:options[start],clientX:start?68:24,clientY:22,pointerId:4,pointerType:type,button:0};
      rail.onpointerdown(data);
      let last;
      for(const [dx,dy] of path){
        last={...data,clientX:data.clientX+dx,clientY:data.clientY+dy};
        rail.onpointermove(last);
      }
      if(cancel)rail.onpointercancel(last);else rail.onpointerup(last);
      options[start].onclick({detail:1,stopPropagation(){},preventDefault(){}});
    }
    assert.equal(active(),0);
    gesture(0,[[12,1]]);
    assert.equal(active(),1);
    gesture(0,[[0,14],[34,18]]);
    assert.equal(active(),1);
    gesture(1,[[-35,1]],{cancel:true});
    assert.equal(active(),1);
    gesture(0,[[21,1],[0,1]]);
    assert.equal(active(),1);
    gesture(1,[[-11,0]],{type:'pen'});
    assert.equal(active(),0);
    gesture(0,[[13,0]],{type:'mouse'});
    assert.equal(active(),0);
    gesture(0,[[47,0]],{type:'mouse'});
    assert.equal(active(),1);
    gesture(0,[[2,1]]);
    assert.equal(active(),0);
  }finally{p.onunload()}
});

test('顺序按钮只显示图标，菜单和键位页先处理 Esc，切换或关闭后释放监听',async()=>{
  const stack=[],listeners=new Map();
  class Scope{register(mod,key,handler){assert.equal(key,'Escape');this.escape=handler}}
  const P=getPlugin({Scope}),p=new P(vault);
  p.app.keymap={pushScope(scope){stack.push(scope)},popScope(scope){assert.equal(stack.pop(),scope)}};
  await loadConfigured(p);p.action();await p.dialog.ready;
  const el=p.dialog.contentEl,find=k=>el.querySelector('.yp-'+k);
  let rect={left:100,right:860},resize;
  const doc=el.ownerDocument;
  doc.defaultView={...doc.defaultView,ResizeObserver:class{
    constructor(cb){resize=cb}
    observe(){}
    disconnect(){resize=null}
  }};
  doc.addEventListener=(key,fn)=>listeners.set(key,fn);
  doc.removeEventListener=(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key)};
  el.getBoundingClientRect=()=>rect;
  doc.createElement=tag=>{
    const element=new Element(tag);
    element.ownerDocument=doc;
    element.closest=selector=>selector==='.yp'?el:null;
    element.getBoundingClientRect=()=>({left:615,right:739});
    return element;
  };
  el.key('2');  // Redraw once after attaching the document fixture.
  const clean=()=>{
    assert.equal(stack.length,0);assert.equal(listeners.size,0);assert.equal(resize,null);
    assert.equal(find('order-trigger').attrs['aria-expanded'],'false');
  };
  assert.equal(find('order-trigger').title,'顺序');
  assert.ok(!find('order-trigger').textContent?.includes('顺序'));
  find('order-trigger').click();
  assert.deepEqual(find('order-menu').children.map(row=>row.children[1].textContent),['顺序','随机','混合']);
  assert.deepEqual(find('order-menu').children.map(row=>row.attrs['aria-checked']),['true','false','false']);
  assert.equal(stack.length,1);
  rect={left:600,right:730};resize();
  assert.equal(find('order-menu').style.transform,'translateX(-15px)');
  rect={left:100,right:860};resize();
  assert.equal(find('order-menu').style.transform,'');
  stack.at(-1).escape({});clean();
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  find('order-trigger').click();listeners.get('pointerdown')({target:find('book')});clean();
  find('keys').click();stack.at(-1).escape({});clean();
  find('order-trigger').click();find('order-menu').children[2].click();clean();
  assert.equal(find('order-trigger').title,'混合');
  find('order-trigger').click();find('order-menu').children[0].click();clean();
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  find('order-trigger').click();p.dialog.close();
  assert.equal(stack.length,0);assert.equal(listeners.size,0);assert.equal(resize,null);
  p.onunload();
});

test('触控暗号和键盘暗号进入同一组的历史，回去保留草稿，送出的点击不落到新题',async()=>{
  const P=getPlugin(),p=new P(vault);
  await loadConfigured(p);p.action();await p.dialog.ready;
  const root=p.dialog.contentEl,doc=root.ownerDocument;
  const find=k=>root.querySelector('.yp-'+k);
  const listeners=new Map();
  doc.defaultView={...fakeWindow};
  doc.addEventListener=(key,fn)=>listeners.set(key,fn);
  doc.removeEventListener=(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key)};
  doc.body=new Element('body');
  doc.createElementNS=(ns,tag)=>{
    const svg=new Element(tag);
    svg.createSVGPoint=()=>({});
    svg.points={appendItem(){}};
    Object.defineProperty(svg,'firstChild',{get:()=>svg.children[0]});
    return svg;
  };
  function stroke(cancel){
    const key=find('keys');
    key.dataset.action='keys';key.isConnected=true;
    const event=i=>({
      button:0,pointerId:1,pointerType:'touch',isPrimary:true,composedPath:()=>[key,root],
      clientX:300+60*Math.cos(i*Math.PI/18),clientY:120+58*Math.sin(i*Math.PI/18),
      preventDefault(){}
    });
    root.events.pointerdown(event(0));
    for(let i=1;i<36;i++)listeners.get('pointermove')(event(i));
    assert.equal(doc.body.children.length,1);
    listeners.get(cancel?'pointercancel':'pointerup')(event(36));
    assert.equal(doc.body.children.length,0);
    assert.equal(listeners.has('pointermove'),false);
  }
  find('choices').children[0].click();
  root.down(' ');
  stroke(true);root.up(' ');
  assert.ok(!find('result'));
  assert.equal(find('choices').children[0].attrs['aria-pressed'],'true');
  stroke(false);
  assert.equal(find('stem').textContent,'还没有历史错题');
  let swallowed=false;
  listeners.get('click')({detail:1,composedPath:()=>[root],preventDefault(){},stopImmediatePropagation(){swallowed=true}});
  assert.ok(swallowed);
  find('wrong').click();
  assert.equal(find('choices').children[0].attrs['aria-pressed'],'true');
  find('action').click();
  find('wrong').click();
  find('choices').children[1].click();
  find('keys').click();
  for(const k of ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a','b','a'])root.key(k);
  assert.equal(find('wrong').title,'返回练习');
  assert.equal(find('count').textContent,'01 / 01');
  find('wrong').click();
  assert.equal(find('wrong').title,'返回全部题目');
  assert.equal(find('choices').children[1].attrs['aria-pressed'],'true');
  stroke(false);
  assert.equal(find('wrong').title,'返回练习');
  assert.equal(find('count').textContent,'01 / 01');
  p.dialog.close();
  assert.equal(listeners.size,0);
  assert.equal(root.events.pointerdown,undefined);
  p.onunload();
});

// Run the actual bundled host. Unit fixtures above can also start Quiz alone.
function unifiedWorkspace(){
  const notices=[],icons=iconLibrary(),lab=studyWorkspace(icons.api),mod={exports:{}};
  vm.compileFunction(fs.readFileSync(path.join(release,'main.js'),'utf8'),['module','require','MutationObserver','console'])(mod,id=>{
    assert.equal(id,'obsidian');
    return {Plugin,Modal,ItemView:FakeItemView,PluginSettingTab:FakeSettings,getLanguage:()=>'zh',
      Notice:class{constructor(msg){notices.push(msg)}},...icons.api};
  },class{disconnect(){}observe(){}},{error(){}});
  lab.w.containerEl=new Element();
  lab.w.containerEl.ownerDocument.querySelectorAll=()=>[];
  lab.app.plugins={enabledPlugins:new Set(['xigai-mirror']),plugins:{}};
  lab.app.vault.adapter.mkdir=async k=>lab.disk.set(k,null);
  const host=lab.wire(new mod.exports(lab.app.vault),'xigai-mirror');
  host.registerDomEvent=()=>{};
  host.stored={marks:{original:2},favorites:{original:true},reviewNotes:{}};
  return {...lab,host,icons,notices};
}

test('桌面和平板使用同一个 Rondino 标题，缩放面板保留组、导入页和 Learn 命令',async t=>{
  for(const mobile of [false,true]){
    const lab=unifiedWorkspace(),{host,app}=lab;
    app.isMobile=mobile;
    t.after(()=>host.onunload());
    await host.onload();await nextUpdate();
    const {view}=lab.panes[0],quiz=lab.find('sv-quiz'),recall=lab.find('sv-recall');
    const command=lab.palette.get('xigai-mirror:open-learn');
    assert.match(command.name,/Learn/);
    for(const width of [480,225,320]){
      view.contentEl.clientWidth=width;view.onResize();
      assert.equal(view.getDisplayText(),'Rondino');
      assert.equal(lab.find('sv-title').textContent,'Rondino');
      assert.equal(lab.find('sv-quiz'),quiz);
      assert.equal(lab.find('sv-recall'),recall);
      assert.equal(lab.tabs[0].name,'Rondino');
      assert.equal(lab.palette.get('xigai-mirror:open-learn'),command);
    }
    view.navigate(null,'导入题库',()=>{});
    view.contentEl.clientWidth=260;view.onResize();
    assert.equal(lab.find('sv-title').textContent,'导入题库');
    view.navigate(null);
    assert.equal(lab.find('sv-title').textContent,'Rondino');
  }
});

test('合并版从同一个入口加载两种题，只有一个窗口、设置页和命令集，记录分开写入',async t=>{
  const lab=unifiedWorkspace(),{host}=lab;
  t.after(()=>host.onunload());
  const folder='.obsidian/plugins/xigai-mirror/quiz';
  await host.onload();await nextUpdate();
  assert.deepEqual(lab.notices,[]);
  assert.equal(host.quiz.directory,folder);
  assert.equal(lab.ribbons.length,1);assert.equal(lab.tabs.length,1);assert.equal(lab.panes.length,1);
  assert.ok(lab.find('sv-quiz'));assert.ok(lab.find('sv-recall'));
  assert.equal(lab.tabs[0].id,'xigai-mirror');
  lab.tabs[0].display();
  assert.deepEqual([...lab.tabs[0].triggers.keys()],['quiz','recall','look']);
  assert.ok(lab.palette.has('xigai-mirror:practice'));
  assert.ok(lab.palette.has('xigai-mirror:open-learn'));
  assert.ok(lab.palette.has('xigai-mirror:random-review'));
  assert.ok([...lab.palette.keys()].every(id=>id.startsWith('xigai-mirror:')));
  assert.equal(lab.w.listenerCount('rounds:skins:v1'),0);
  const attempt={version:1,stats:{q1:{errors:1}},sessions:{}};
  await host.quiz.putProgress(attempt);
  assert.deepEqual(JSON.parse(lab.disk.get(folder+'/data.json')),attempt);
  assert.equal(host.s.marks.original,2);assert.equal(host.s.favorites.original,true);
  assert.equal(host.stored.sessions,undefined);
});

test('旧插件仍启用时保留背诵面板，不接管旧版选择题，也不写新目录',async t=>{
  for(const how of ['enabled','loaded']){
    const {app,host,disk,notices,palette,find}=unifiedWorkspace();
    t.after(()=>host.onunload());
    if(how==='enabled')app.plugins.enabledPlugins.add('yiji-practice');
    else app.plugins.plugins['yiji-practice']={};
    await host.onload();await nextUpdate();
    assert.ok(find('sv-recall'));assert.equal(find('sv-quiz'),undefined);
    assert.ok(!host.quiz);assert.ok(!palette.has('xigai-mirror:practice'));
    assert.ok(!disk.has('.obsidian/plugins/xigai-mirror/quiz'));
    assert.equal(notices.length,1);assert.match(notices[0],/停用旧版 Quiz Rounds，再重新加载 Rondino/);
  }
});

test('旧选择题存档损坏时保留文件，背诵仍可用',async t=>{
  const {host,disk,notices,find}=unifiedWorkspace();
  t.after(()=>host.onunload());
  const source='.obsidian/plugins/yiji-practice/data.json';
  disk.set(source,'{');
  await host.onload();await nextUpdate();
  assert.ok(!host.quiz);assert.ok(find('sv-recall'));
  assert.equal(host.s.marks.original,2);
  assert.equal(disk.get(source),'{');
  assert.ok(!disk.has('.obsidian/plugins/xigai-mirror/quiz'));
  assert.match(notices[0],/选择题记录读取失败/);
});

test('误把 Quiz 进度当成 Recall 存档时拒绝覆盖',async()=>{
  const {host,disk}=unifiedWorkspace();
  host.stored={version:1,stats:{},sessions:{}};
  await assert.rejects(host.onload(),/背诵数据格式/);
  host.onunload();
  assert.equal(disk.size,0);assert.equal(host.writes.length,0);
});

test('Obsidian 替换原工作区占位窗格时，保留原位置且只装载一个 Learn',async t=>{
  const {host,w,panes,find}=unifiedWorkspace();
  t.after(()=>host.onunload());
  const type='study-view-area-v2',original=w.getRightLeaf(),lookup=w.getLeavesOfType;
  let placeholder=true;
  w.getLeavesOfType=kind=>kind===type&&placeholder?[original]:lookup(kind);
  const register=host.registerView;
  host.registerView=(name,factory)=>{register.call(host,name,factory);placeholder=false};
  await host.onload();
  assert.equal(panes.length,0);
  await original.setViewState({type});
  await nextUpdate();
  assert.equal(panes.length,1);assert.equal(panes[0],original);
  assert.equal(panes[0].getRoot(),w.rightSplit);
  assert.ok(find('sv-quiz'));assert.ok(find('sv-recall'));
});

test('导入期间停用插件，异步加载结束后不再创建面板或命令',async()=>{
  const {host,app,palette,panes}=unifiedWorkspace();
  let pending;
  const wait=new Promise(resolve=>{pending=resolve});
  let entered;
  const started=new Promise(resolve=>{entered=resolve});
  app.vault.adapter.exists=async()=>{entered();await wait;return true};
  const loading=host.onload();
  await started;host.onunload();pending();
  await loading;await nextUpdate();
  assert.ok(!host.quiz);assert.equal(panes.length,0);
  assert.ok(!palette.has('xigai-mirror:practice'));
});
