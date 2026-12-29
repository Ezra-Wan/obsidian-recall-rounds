const {test}=require("node:test")
const assert=require("node:assert/strict")
const {EventEmitter}=require("node:events")
const {readFileSync}=require("node:fs")
const {compileFunction}=require("node:vm")
const mod={exports:{}}
compileFunction(readFileSync(require.resolve("../main.js"),"utf8"),["module","require"])(mod,id=>{
  assert.equal(id,"obsidian")
  return {Plugin:class {}}
})

function fixture(stored,peer,lang="zh",PluginClass=mod.exports,writeText){
  const p=new PluginClass(), workspace=new EventEmitter()
  const commands=new Map(),writes=[],changes=[],presence=[]
  workspace.trigger=workspace.emit
  if(writeText)workspace.containerEl={ownerDocument:{defaultView:{navigator:{clipboard:{writeText}}}}}
  workspace.getLeavesOfType=()=>[]
  workspace.getActiveFile=()=>null
  workspace.on("study-view:query-v1",reply=>reply(peer))
  workspace.on("study-view:change-v1",next=>changes.push(next))
  workspace.on("study-view:recall-v1",on=>presence.push(on))
  const doc={querySelectorAll:()=>[],createElement:()=>({
    ownerDocument:doc,children:[],attrs:{},classList:{add(){},toggle(){}},style:{setProperty(){}},
    setAttribute(key,value){this.attrs[key]=String(value)},
    querySelector(selector){for(const child of this.children){if(child.className?.split(" ").includes(selector.slice(1)))return child;const hit=child.querySelector(selector);if(hit)return hit}return null},querySelectorAll(){return []},
    replaceChildren(){this.children=[]},focus(){},select(){this.selected=true},getAttribute(key){return this.attrs[key]},removeAttribute(key){delete this.attrs[key]},
    appendChild(child){this.children.push(child);child.parentElement=this;return child},remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this)},
    insertBefore(child,before){this.children.splice(this.children.indexOf(before),0,child);child.parentElement=this},
    click(){this.onclick({stopPropagation(){},preventDefault(){}})}
  })}
  Object.assign(p,{
    app:{workspace,loadLocalStorage:key=>key==="study-view:visible:v1"?stored:null,
      saveLocalStorage:(key,value)=>writes.push([key,value])},
    document:doc,bar:doc.createElement(),guideLang:lang,idx:new Map(),
    obs:{disconnect(){},observe(){}},s:{marks:{a:2},options:{},decks:[]},
    registerEvent(){},addCommand(cmd){commands.set(cmd.id,cmd)},
    addRibbonIcon(icon,label,onclick){const el=doc.createElement();el.icon=icon;el.onclick=onclick;this.launcher=el;return el}
  })
  p.registerStudyView()
  const button=p.launcher
  const toggle=()=>commands.get("toggle-study-view").callback()
  return {p,workspace,button,toggle,writes,changes,presence,commands}
}

test("Recall can register and release the top-left Rounds mark on its own",()=>{
  const icons=new Map(),mod={exports:{}}
  compileFunction(readFileSync(require.resolve("../main.js"),"utf8"),["module","require"])(mod,()=>({
    Plugin:class {},addIcon:(id,svg)=>icons.set(id,svg),removeIcon:id=>icons.delete(id)
  }))
  const {p,button}=fixture(false,undefined,"zh",mod.exports)
  assert.equal(button.icon,"rounds-learn-mark")
  assert.ok(icons.get(button.icon).includes('cx="5.45" cy="5.4" r="1.64"'))
  assert.ok(icons.get(button.icon).includes("M2.75 11.15 A9.3 9.3 0 1 0 11.33 2.72"))
  p.onunload()
  assert.equal(icons.size,0)
})

test("permanent ribbon button and command publish one boolean per toggle and preserve reviews",()=>{
  const {p,button,toggle,writes,changes,presence}=fixture()
  const state=structuredClone(p.s)
  assert.equal(p.studyVisible,true)
  assert.match(button.attrs["aria-label"],/Learn/)
  assert.equal(p.bar.children.length,0)
  assert.deepEqual(presence,[true])
  button.click()
  assert.equal(p.studyVisible,false)
  assert.equal(button.attrs["aria-expanded"],"false")
  toggle()
  assert.equal(button.attrs["aria-expanded"],"true")
  assert.deepEqual(changes,[false,true])
  assert.deepEqual(writes,[["study-view:visible:v1",false],["study-view:visible:v1",true]])
  assert.deepEqual(p.s,state)
})

test("live peer wins over disk, remote changes are silent and stale listeners are inert",()=>{
  assert.equal(fixture(false).p.studyVisible,false)
  const {p,workspace:w,button,toggle,writes,changes,presence}=fixture(true,false,"en")
  assert.equal(p.studyVisible,false)
  assert.match(button.attrs["aria-label"],/Learn/i)
  w.trigger("study-view:change-v1","true")
  assert.equal(p.studyVisible,false)
  w.trigger("study-view:change-v1",true)
  assert.equal(p.studyVisible,true)
  const replies=[]
  w.trigger("study-view:query-v1",value=>replies.push(value))
  w.trigger("study-view:recall-query-v1",value=>replies.push(value))
  assert.deepEqual(replies,[false,true,true])
  assert.deepEqual(changes,["true",true])
  p.onunload()
  assert.deepEqual(presence,[true,false])
  w.trigger("study-view:change-v1",false)
  w.trigger("study-view:recall-query-v1",value=>replies.push(value))
  toggle()
  assert.deepEqual(replies,[false,true,true])
  assert.deepEqual(writes,[])
  assert.deepEqual(changes,["true",true,false])
})

test("ribbon hide clears all windows, leaves prompt text intact and suspends old actions",()=>{
  const {p,workspace:w,button,changes}=fixture()
  const doc=p.document
  const hide=button
  const old={path:"chapter.md",key:"one",line:1,rev:"stable"}
  p.idx.set(old.path,{def:1,entries:[old],rev:old.rev})
  assert.ok(p.valid(old))
  let cleared=0,unwrapped=0,redrawn=0
  const extra={}
  for(const d of [doc,extra]){
    const text={data:"Q: Original prompt"}
    d.querySelectorAll=selector=>{
      if(selector.includes(".xr-inline"))return [{closest:()=>null,remove(){cleared++}}]
      if(selector===".xr-qline")return [{childNodes:[text],replaceWith(node){
        assert.equal(node,text)
        unwrapped++
      }}]
      return []
    }
  }
  w.iterateAllLeaves=visit=>visit({view:{containerEl:{ownerDocument:extra}}})
  p.redraw=()=>redrawn++
  p.registerGroups()
  hide.click()
  assert.deepEqual(changes,[false])
  assert.equal(cleared,2)
  assert.equal(unwrapped,2)
  assert.equal(redrawn,1)
  assert.equal(p.valid(old),false)
  p.assign(old.path,false,1)
  assert.equal(p.s.groups,undefined)
  button.click()
  assert.equal(redrawn,2)
  assert.ok(p.valid(old))
})

test("no storage still allows changes, hidden hotkeys cannot reopen review UI",()=>{
  const {p,button,changes,commands}=fixture()
  p.registerGroups()
  p.app.saveLocalStorage=()=>{throw Error("read-only")}
  const group=commands.get("quick-group")
  assert.equal(group.checkCallback(true),true)
  button.click()
  assert.equal(group.checkCallback(true),false)
  assert.equal(group.checkCallback(false),false)
  assert.equal(p.dialog,undefined)
  button.click()
  assert.equal(group.checkCallback(true),true)
  assert.deepEqual(changes,[false,true])
})

test("Learn opens a hidden review panel once and never toggles a visible one off",async()=>{
  for(const lang of ["zh","en"]){
    const {p,commands,changes,writes}=fixture(false,undefined,lang)
    const hits=[...commands.values()].filter(c=>/learn/i.test(c.name))
    assert.equal(hits.length,1)
    assert.equal(hits[0].id,"open-learn")
    await hits[0].callback()
    await hits[0].callback()
    assert.equal(p.studyVisible,true)
    assert.deepEqual(changes,[true])
    assert.deepEqual(writes,[["study-view:visible:v1",true]])
    assert.deepEqual(p.s.marks,{a:2})
    p.onunload()
    await hits[0].callback()
    assert.deepEqual(changes,[true])
  }
})
test("minimal group menu handles touch, scroll, native context menus and detached rows",()=>{
  let timer,opened=0,minimal=true,click
  const source=readFileSync(require.resolve("../main.js"),"utf8")
  const attach=compileFunction(source+"\nreturn load('./group-controls').studyRowMenu",["module","require","setTimeout","clearTimeout"])(
    {},()=>({Plugin:class {}}),fn=>timer=fn,()=>timer=null)
  const row={isConnected:true,closest:()=>minimal,addEventListener(name,fn){if(name==="click")click=fn}}
  const down={pointerId:3,pointerType:"touch",button:0,isPrimary:true,clientX:20,clientY:40,
    target:{closest:()=>false},preventDefault(){},stopPropagation(){}}
  class Menu{addItem(){} showAtMouseEvent(){opened++}}
  attach(row,Menu,[["Edit group","pencil",()=>{}]])
  row.onpointerdown(down);row.onpointermove({...down,clientY:60})
  assert.equal(timer,null)
  row.onpointerdown(down);row.onpointerup()
  assert.equal(timer,null)
  row.onpointerdown({...down,target:{closest:()=>true}})
  assert.equal(timer,null)
  row.onpointerdown(down);row.oncontextmenu(down)
  assert.equal(timer,null);assert.equal(opened,1)
  row.onpointerdown(down);timer();row.onpointerup();row.oncontextmenu(down)
  assert.equal(opened,2)
  let prevented=false
  click({detail:1,preventDefault(){prevented=true},stopImmediatePropagation(){}})
  assert.equal(prevented,true)
  row.onpointerdown(down);row.isConnected=false;timer()
  assert.equal(opened,2)
  row.isConnected=true;minimal=false;timer=null;row.onpointerdown(down)
  assert.equal(timer,null)
  row.oncontextmenu(down)
  assert.equal(opened,3)
})

test("empty and populated groups stay on the same panel with identical editing, modes and keyboard actions",()=>{
  const {p}=fixture(true)
  const deck={id:2,name:"习概"},empty={id:3,name:"空组"}
  const note={path:"章节.md",def:2,members:[deck.id],qs:[{key:"a"},{key:"b"}]}
  Object.assign(p.s,{decks:[empty,deck],skip:{},sections:{},favorites:{b:true}})
  p.idx.set(note.path,note);p.items=[note];p.dock=p.document.createElement()
  const original=structuredClone(p.s),calls=[]
  p.studyArea.settings=tab=>calls.push(["settings",tab])
  p.editGroup=(...args)=>calls.push(["create",...args])
  p.showGroup=(...args)=>calls.push(["manage",...args])
  p.randomReview=id=>calls.push(["random",id])
  p.renderDock()
  const panel=p.dock.children.at(-1)
  const rail=panel.querySelector(".sv-mode"),list=panel.querySelector(".sv-group-list")
  assert.equal(rail.attrs.role,"radiogroup")
  assert.equal(panel.querySelector(".sv-kind").querySelector(".sv-label"),null)
  const add=panel.querySelector(".sv-tail")
  assert.equal(add.title,"新建背诵组")
  for(const b of [...rail.children.slice(1),add]){
    assert.equal(b.title,b.attrs["aria-label"]);assert.ok(b.querySelector(".sv-symbol"))
  }
  assert.deepEqual(rail.children.slice(1).map(n=>n.attrs["aria-label"]),["背诵组","收藏题"])
  const row=(i,key)=>list.children[i].querySelector("."+key)
  assert.equal(list.children.length,2)
  assert.equal(row(0,"sv-count").textContent,"0 / 0")
  assert.equal(row(0,"sv-go").disabled,true)
  assert.equal(row(1,"sv-count").textContent,"1 / 2")
  assert.equal(row(1,"sv-meter").attrs["aria-valuenow"],"50")
  assert.equal(row(1,"xr-layer-1").style.width,"50%")
  p.openPreferences();panel.querySelector(".sv-tail").click()
  row(0,"sv-manage").click();row(1,"sv-manage").click();row(1,"sv-go").click()
  assert.deepEqual(calls,[["settings","recall"],["create"],["manage","notes",empty],["manage","notes",deck],["random",2]])
  list.scrollTop=45
  rail.children[2].click()
  assert.equal(list.children.length,2);assert.equal(list.scrollTop,45)
  assert.equal(rail.children[2].attrs["aria-checked"],"true")
  assert.equal(row(0,"sv-count").textContent,"0")
  assert.equal(row(1,"sv-count").textContent,"1")
  for(const i of [0,1]){
    assert.equal(row(i,"sv-fill").style.width,"100%")
    assert.equal(row(i,"sv-meter").attrs["aria-hidden"],"true")
    assert.equal(row(i,"sv-meter").title,"")
    assert.equal(row(i,"sv-manage").parentElement,row(i,"sv-go").parentElement)
  }
  row(1,"sv-go").click()
  assert.deepEqual(calls.at(-1),["random",2])
  rail.children[2].onkeydown({key:"ArrowLeft",preventDefault(){},stopPropagation(){}})
  assert.equal(rail.children[1].attrs["aria-checked"],"true")
  assert.equal(row(1,"sv-count").textContent,"1 / 2")
  assert.deepEqual(p.s,original)
  p.onunload()
})

test("renamed plugin keeps its installation and data identity",()=>{
  const manifest=require("../manifest.json")
  assert.equal(manifest.name,"Recall Rounds · 背大题")
  assert.equal(manifest.id,"xigai-mirror")
  assert.equal(manifest.author,"Ezra-Wan")
  assert.match(manifest.description,/大题.*打卡.*抽背/)
  assert.doesNotMatch(manifest.description,/Obsidian|Learn|[\r\n]/i)
})

function compactViews(){
  const {p}=fixture(true)
  const bindings=new Map()
  const doc=p.document,element=doc.createElement
  doc.createElement=tag=>Object.assign(element(),{
    tag,append(text){this.children.push({textContent:text,children:[]})},
    replaceChildren(){this.children=[]},contains(){return false}
  })
  class Modal{
    constructor(){
      this.scope={register:(_,key,fn)=>bindings.set(key,fn)}
      this.modalEl=element()
      this.contentEl=element()
    }
    setTitle(title){this.title=title}
    close(){this.closed=true}
  }
  const source=readFileSync(require.resolve("../main.js"),"utf8")
  const views=compileFunction(source+"\nreturn load('./group-dialog')",["module","require"])({},()=>({
    Plugin:class {},Modal,setIcon:(node,name)=>{node.icon=name}
  }))
  return {p,bindings,...views}
}

test("note memberships use icons and keep action names, number keys and manage separate",()=>{
  const {p,bindings,GroupDialog}=compactViews()
  const changes=[],seed={path:"课程/绪论.md",members:[1]}
  p.s.decks=[{name:"甲",id:1},{name:"乙",id:2}]
  p.toggleFile=(path,id)=>changes.push([path,id])
  p.editGroup=deck=>changes.push(["edit",deck.id])
  const dialog=new GroupDialog(p,"pick",null,seed)
  dialog.onOpen()
  const [a,b]=dialog.contentEl.children.find(n=>n.className==="xr-picker").children
  assert.equal(a.children.at(-1).icon,"check")
  assert.equal(b.children.at(-1).icon,"plus")
  assert.equal(a.attrs["aria-pressed"],"true")
  assert.equal(b.attrs["aria-pressed"],"false")
  assert.match(a.attrs["aria-label"],/甲.*移出/)
  assert.match(b.attrs["aria-label"],/乙.*加入/)
  bindings.get("2")({repeat:true})
  bindings.get("2")({})
  assert.ok(dialog.closed)
  const management=new GroupDialog(p,"pick",null,null)
  management.onOpen()
  const row=management.contentEl.children[0].children[0]
  assert.equal(row.children.at(-1).icon,"pencil")
  assert.equal(row.attrs["aria-pressed"],undefined)
  row.click()
  assert.deepEqual(changes,[[seed.path,2],["edit",1]])
  assert.deepEqual(p.s.marks,{a:2})
  p.onunload()
})

test("the release keeps language and hotkeys without commands to create practice notes",async()=>{
  const source=readFileSync(require.resolve("../main.js"),"utf8")
  const {guideCommands,guideBindings,writingParts,setupLanguage}=compileFunction(
    source+"\nreturn {...load('./language'),...load('./remark')}",["module","require"]
  )({},()=>({Plugin:class {}}))
  const ids=guideCommands.map(c=>c.id)
  assert.deepEqual(ids,["quick-group","new-group","manage-groups","review-settings","random-review"])
  const p={app:{loadLocalStorage:()=>"zh"},registerMarkdownCodeBlockProcessor(){assert.fail("unexpected tutorial")}}
  setupLanguage(p)
  assert.equal(p.guideLang,"zh")
  assert.deepEqual(Object.keys((await guideBindings(p)).keys),ids)
  for(const kind of ["question-review-guide","recall-rounds-guide"]){
    const fence=String.fromCharCode(96).repeat(3)
    const note={rev:["### A","answer","",fence+kind,fence,"other text"].join("\n"),entries:[]}
    assert.equal(writingParts(note,{line:0,level:3}).answer.value,"answer")
  }
})

test("AI import uses just the needed rule and handles omitted files and disabled formats",async()=>{
  const copies=[]
  const {p,commands}=fixture(false,undefined,"en",mod.exports,text=>copies.push(text))
  const copy=commands.get("copy-ai-import")
  assert.ok(copy)
  p.s.decks=[{id:1,name:"private-deck"}]
  p.s.options={matching:{levels:[2],prefixes:["private-prefix"]},autoGroup:1,omitFiles:"private-file"}
  await copy.callback()
  assert.match(copies[0],/"## "/)
  assert.doesNotMatch(copies[0],/private-|<!-- quiz/)
  assert.match(copies[0],/recall group/)
  p.s.options={matching:{levels:[],prefixes:["复习："]},autoGroup:0,omitFiles:"导入"}
  await copy.callback()
  assert.match(copies[1],/复习：/)
  assert.match(copies[1],/eligible new file/)
  assert.match(copies[1],/recall group/)
  p.s.options.matching.prefixes=[]
  await copy.callback()
  assert.match(copies[2],/No recall rules/)
  assert.deepEqual(p.s.marks,{a:2})
  p.onunload()
})

test("the shared ribbon passes through system shortcuts and input methods",()=>{
  const {p,button,writes}=fixture(false)
  for(const state of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{keyCode:229},{defaultPrevented:true}]){
    for(const key of [" ","Enter"])button.onkeydown({key,...state,preventDefault(){assert.fail("reserved shortcut")}})
  }
  assert.deepEqual(writes,[])
  button.onkeydown({key:" ",repeat:true,preventDefault(){},stopPropagation(){}})
  assert.deepEqual(writes,[])
  button.onkeydown({key:" ",preventDefault(){},stopPropagation(){}})
  assert.deepEqual(writes,[["study-view:visible:v1",true]])
  p.onunload()
})

test("inline rename respects IME, updates commands and persists only the group name",async()=>{
 const {p,commands}=fixture(true)
 const log=[]
 Object.assign(p,{dock:p.document.createElement(),version:1,groupCommands:new Map(),queue:Promise.resolve(),
  saveData:async state=>log.push(state),removeCommand:id=>commands.delete(id)})
 const deck={id:1,name:"原名"}
 Object.assign(p.s,{decks:[deck,{id:2,name:"其他"}],favorites:{a:true},skip:{},sections:{},groups:{"甲.md":1}})
 p.items=[{path:"甲.md",def:1,members:[1],qs:[{key:"a"}]}]
 p.refreshCommands();p.renderDock()
 const state=structuredClone(p.s),pick=()=>p.dock.querySelector(".sv-bank-pick")
 const input=()=>p.dock.querySelector(".sv-rename-input")
 const event=key=>({key,stopPropagation(){},preventDefault(){}})
 pick().click();assert.ok(!input()&&!p.dialog)
 pick().ondblclick(event());assert.equal(input().selected,true)
 input().value="其他";input().onkeydown(event("Enter"));assert.equal(input().attrs["aria-invalid"],"true")
 input().onkeydown(event("Escape"));assert.equal(log.length,0);assert.equal(deck.name,"原名")
 pick().onclick({...event("Enter"),detail:0,isTrusted:true});input().value="新名称";input().oncompositionstart()
 input().onkeydown(event("Enter"));assert.equal(deck.name,"原名")
 input().oncompositionend();const first=input()
 p.version++;p.renderDock();assert.equal(input(),first)
 input().onkeydown(event("Enter"));await p.queue
 state.decks[0].name="新名称"
 assert.deepEqual(log,[state]);assert.deepEqual(p.s,state)
 assert.ok(!input()&&!p.dialog)
 assert.match(commands.get("toggle-group-1").name,/新名称/)
 assert.equal(pick().querySelector(".sv-label").textContent,"新名称")
 pick().ondblclick(event());input().value="  失焦保存  ";input().onblur();await p.queue
 assert.equal(log.at(-1).decks[0].name,"失焦保存")
 assert.equal(log.length,2)
})
