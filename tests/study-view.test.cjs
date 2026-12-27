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

function fixture(stored,peer,lang="zh"){
  const p=new mod.exports(), workspace=new EventEmitter()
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
    bar:doc.createElement(),guideLang:lang,guideBlocks:new Set(),idx:new Map(),
    obs:{disconnect(){},observe(){}},s:{marks:{a:2},options:{},decks:[]},
    registerEvent(){},addCommand(cmd){commands.set(cmd.id,cmd)}
  })
  p.registerStudyView()
  const button=p.bar.children.find(b=>b.className?.split(" ").includes("xr-study-toggle"))
  const toggle=()=>commands.get("toggle-study-view").callback()
  return {p,workspace,button,toggle,writes,changes,presence,commands}
}

test("status button and command publish one boolean per toggle and preserve reviews",()=>{
  const {p,button,toggle,writes,changes,presence}=fixture()
  const state=structuredClone(p.s)
  assert.equal(p.studyVisible,true)
  assert.match(button.textContent,/学习视图/)
  assert.deepEqual(presence,[true])
  button.click()
  assert.equal(p.studyVisible,false)
  assert.equal(button.attrs["aria-pressed"],"false")
  toggle()
  assert.equal(button.attrs["aria-pressed"],"true")
  assert.deepEqual(changes,[false,true])
  assert.deepEqual(writes,[["study-view:visible:v1",false],["study-view:visible:v1",true]])
  assert.deepEqual(p.s,state)
})

test("live peer wins over disk, remote changes are silent and stale listeners are inert",()=>{
  assert.equal(fixture(false).p.studyVisible,false)
  const {p,workspace:w,button,toggle,writes,changes,presence}=fixture(true,false,"en")
  assert.equal(p.studyVisible,false)
  assert.match(button.textContent,/Study view/i)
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

test("sidebar hide clears all windows, leaves prompt text intact and suspends old actions",()=>{
  const {p,workspace:w,button,changes}=fixture()
  const doc=p.bar.ownerDocument,sidebar=doc.createElement()
  p.panels(sidebar)
  const hide=sidebar.children[0].children.find(b=>b.className.includes("xr-hide-study"))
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
