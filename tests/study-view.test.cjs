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

function fixture(stored,peer,lang="zh",PluginClass=mod.exports){
  const p=new PluginClass(), workspace=new EventEmitter()
  const commands=new Map(),writes=[],changes=[],presence=[]
  workspace.trigger=workspace.emit
  workspace.getLeavesOfType=()=>[]
  workspace.getActiveFile=()=>null
  workspace.on("study-view:query-v1",reply=>reply(peer))
  workspace.on("study-view:change-v1",next=>changes.push(next))
  workspace.on("study-view:recall-v1",on=>presence.push(on))
  const doc={querySelectorAll:()=>[],createElement:()=>({
    ownerDocument:doc,children:[],attrs:{},classList:{add(){},toggle(){}},
    setAttribute(key,value){this.attrs[key]=String(value)},
    querySelector(){return null},querySelectorAll(){return []},
    appendChild(child){this.children.push(child)},remove(){},
    click(){this.onclick({stopPropagation(){},preventDefault(){}})}
  })}
  Object.assign(p,{
    app:{workspace,loadLocalStorage:key=>key==="study-view:visible:v1"?stored:null,
      saveLocalStorage:(key,value)=>writes.push([key,value])},
    document:doc,bar:doc.createElement(),guideLang:lang,guideBlocks:new Set(),idx:new Map(),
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
test("renamed plugin keeps its installation and data identity",()=>{
  const manifest=require("../manifest.json")
  assert.equal(manifest.name,"Recall Rounds · 背大题")
  assert.equal(manifest.id,"xigai-mirror")
  assert.match(manifest.description,/Obsidian 背题/)
})
