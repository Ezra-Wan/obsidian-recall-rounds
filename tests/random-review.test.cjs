// node --test tests/random-review.test.cjs   (Node 22.15+ or 24, no vault or npm install)
const {test} = require("node:test")
const assert = require("node:assert/strict")
const {registerHooks} = require("node:module")

// Supply a minimal host while loading the actual, unbundled release.
const stub = require("node:url").pathToFileURL(__filename + ".host.cjs").href
const hook = registerHooks({
  resolve(id, context, next) {
    return id === "obsidian" ? {url:stub, shortCircuit:true} : next(id, context)
  },
  load(url, context, next) {
    if(url!==stub)return next(url, context)
    return {format:"commonjs",shortCircuit:true,source:"module.exports={Plugin:class {},Notice:class {}}"}
  }
})
const Study = require("../main.js")
hook.deregister()
// Inspect pure selection helpers without changing the plugin's public entry point.
const {noteTree,noteSelection,chooseNotes,titleGroups,renamedChapters,outlineKey,makeEditSnapshot,saveQuestionEdit,insertQuestion,readingChanges,applyDiskChanges,newQuestionSnapshot}=new Function("module","require",
 require("node:fs").readFileSync(require.resolve("../main.js"),"utf8")+
 "\nreturn {noteTree,noteSelection,chooseNotes,titleGroups,renamedChapters,outlineKey,makeEditSnapshot,saveQuestionEdit,insertQuestion,readingChanges,applyDiskChanges,newQuestionSnapshot}")({},()=>({Plugin:class{}}))

async function fixture(notes, overrides={}) {
  const files = new Map(Object.keys(notes).map(path => [path, {path, extension:"md"}]))
  const opened = []
  const leaf = {
    view:{file:null, getViewType:()=>"markdown", getMode:()=>"preview",
      getViewData:()=>notes[leaf.view.file.path],
      setEphemeralState:({line})=>opened.push([leaf.view.file.path,line])},
    getViewState:()=>({state:{file:leaf.view.file?.path,mode:"preview"}}),
    async openFile(file) { leaf.view.file = file }
  }
  const vault = {
    getMarkdownFiles:()=>Array.from(files.values()), getAbstractFileByPath:path=>files.get(path),
    cachedRead:async file=>notes[file.path]
  }
  const workspace = {
    getMostRecentLeaf:()=>leaf, getLeavesOfType:()=>[leaf], getLeaf:()=>leaf,
    async revealLeaf() {}, setActiveLeaf() {}
  }
  const p = new Study()
  const commands = new Map()
  Object.assign(p, {
    app:{vault,workspace}, idx:new Map(), raw:new Map(), items:[], seq:0, version:0,
    guideLang:"en", paint(){}, refresh(){},
    addCommand(cmd) { commands.set(cmd.id,cmd) },
    removeCommand(id) { commands.delete(id) },
    s:{decks:[{id:1,name:"A"},{id:2,name:"B"}], groups:{},folders:{},sections:{},documents:{},
       marks:{},skip:{},options:{autoGroup:1},...overrides}
  })
  p.registerGroups()
  await p.loadNotes()
  const qs = path=>p.idx.get(path).qs
  const run = ()=>commands.get("random-review").callback()
  return {p, qs, run, opened, leaf, vault, workspace, commands}
}

test("first pass, shared notes, and exclusions use the same rules as progress", async t=>{
  const {p,qs,run,opened,commands}=await fixture({
    "shared.md":"### New\nQ: Seen\nQ: Complete",
    "second.md":"Q: Other",
    "off.md":"### Outside",
    "skip.md":"## First\n### Omit\n## Second\nQ: Omit this too",
    "document.md":"### Skip whole note",
    "twins.md":"### Twins\nQ: Twins",
    "ignore.md":"Q: Ignored"
  },{options:{autoGroup:1,omitFiles:"ignore"},groups:{"shared.md":[1,2],"second.md":2,"off.md":0},documents:{"document.md":true}})
  const [fresh,once,full]=qs("shared.md")
  p.s.skip[qs("skip.md")[0].key]=true
  p.s.sections[qs("skip.md")[1].sectionKey]=true
  p.s.marks[once.key]=1
  p.s.marks[full.key]=3
  const before=structuredClone(p.s)
  assert.equal(commands.get("random-review").hotkeys,undefined)
  const rng=t.mock.method(Math,"random",()=>0.51)
  assert.equal((await run()).key,qs("second.md")[0].key)
  assert.equal((await run()).key,fresh.key)
  rng.mock.mockImplementation(()=>0.999999)
  assert.equal((await p.randomReview(1)).key,fresh.key)
  assert.equal(await p.randomReview(99),undefined)
  assert.deepEqual(opened,[["second.md",0],["shared.md",0],["shared.md",0]])
  assert.deepEqual(p.s,before)
  // An explicit document override takes priority over item and section skips.
  p.s.documents["skip.md"]=false
  assert.equal((await run()).title,"Q: Omit this too")
})

test("one check has twice the weight of two, even with just one of each",async t=>{
  const {p,qs,run}=await fixture({"a.md":"### One\nQ: Two"})
  const [one,two]=qs("a.md")
  p.s.marks[one.key]=1
  p.s.marks[two.key]=2
  let r=0
  t.mock.method(Math,"random",()=>r)
  const counts=[0,0,0]
  for(let i=0;i<300;i++){
    r=(i+0.5)/300
    counts[p.mark(await run())]++
  }
  assert.deepEqual(counts,[0,200,100])
})

test("each question has its own chance, independent of group count or bucket size",async t=>{
  const {p,qs,run}=await fixture({"a.md":"### A\n### B","b.md":"### C"},
    {groups:{"a.md":[1,2]}})
  const [a,b,c]=[...qs("a.md"),...qs("b.md")]
  p.s.marks[a.key]=1
  p.s.marks[b.key]=1
  p.s.marks[c.key]=2
  const random=t.mock.method(Math,"random",()=>0)
  assert.equal((await run()).key,a.key)
  assert.equal((await run()).key,b.key)
  random.mock.mockImplementation(()=>0.79999)
  assert.equal((await run()).key,a.key)
  random.mock.mockImplementation(()=>0.8)
  assert.equal((await run()).key,c.key)
})

test("pending, skipped, duplicate and finished questions never trigger navigation",async()=>{
  const {p,qs,run,opened}=await fixture({"a.md":"### A","b.md":"Q: X\nQ: X"})
  const [a]=qs("a.md")
  p.indexed=false
  await run()
  p.indexed=true
  p.raw.get(a.path).list.pending=true
  await run()
  p.raw.get(a.path).list.pending=false
  p.s.skip[a.key]=true
  await run()
  p.s.skip[a.key]=false
  p.s.marks[a.key]=3
  await run()
  assert.deepEqual(opened,[])
})

test("a slow read cannot hijack another tab, review an obsolete line or duplicate a jump",async()=>{
  const {p,qs,run,opened,vault,workspace,leaf}=await fixture({"a.md":"### Original"})
  const [q]=qs("a.md")
  let finish
  vault.cachedRead=()=>new Promise(resolve=>{finish=resolve})
  const first=run()
  assert.equal(await run(),undefined)
  workspace.getMostRecentLeaf=()=>({view:{file:{path:"b.md"}}})
  finish(q.rev)
  await first
  workspace.getMostRecentLeaf=()=>leaf
  const moved=run()
  finish("\n"+q.rev)
  await moved
  const completed=run()
  p.s.marks[q.key]=3
  finish(q.rev)
  await completed
  delete p.s.marks[q.key]
  const unload=run()
  p.dead=true
  finish(q.rev)
  await unload
  assert.deepEqual(opened,[])
  assert.equal(leaf.view.file,null)
})

test("a deferred background tab is loaded once before focusing its exact question",async()=>{
  const {run,opened,leaf,vault,workspace}=await fixture({"saved.md":"## A\n### Ready"})
  const calls=[]
  const file=vault.getAbstractFileByPath("saved.md")
  const saved={
    isDeferred:true,view:{},getViewState:()=>({state:{file:file.path,mode:"preview"}}),
    async loadIfDeferred(){
      calls.push("load")
      this.isDeferred=false
      this.view={...leaf.view,file,getViewData:()=>"## A\n### Ready",
                 setEphemeralState:({line})=>opened.push([file.path,line])}
    }
  }
  workspace.getLeavesOfType=()=>[leaf,saved]
  workspace.revealLeaf=async target=>{assert.equal(target,saved);calls.push("reveal")}
  workspace.setActiveLeaf=target=>{assert.equal(target,saved);calls.push("activate")}
  await run()
  assert.deepEqual(calls,["load","reveal","activate"])
  assert.deepEqual(opened,[["saved.md",1]])
  assert.equal(leaf.view.file,null)
})

const quizOpen='<!-- quiz -->', quizClose='<!-- /quiz -->'
test("choice blocks cannot alter review counts, heading ancestry or random-review lines",async()=>{
  const inside=[quizOpen,"## Hidden chapter","### Coincident","Q: Private example","---","### Quiz",quizClose]
  const outside=["## Chapter","### Coincident","Q: Explain"]
  const plain=await fixture({"A.md":outside.join("\n")})
  const {p,qs,run,opened}=await fixture({"A.md":[...outside.slice(0,2),...inside,outside[2]].join("\r\n")})
  assert.deepEqual(qs("A.md").map(q=>q.key),plain.qs("A.md").map(q=>q.key))
  assert.deepEqual(qs("A.md").map(q=>q.line),[1,9])
  assert.ok(qs("A.md").every(q=>!q.conflict))
  assert.ok(p.idx.get("A.md").quizLabels.has("3 Coincident"))
  p.s.marks[qs("A.md")[0].key]=2
  assert.deepEqual(p.stats(p.items),{n:2,d:1,rounds:[1,1,0]})
  assert.equal((await run()).line,9)
  assert.deepEqual(opened,[["A.md",9]])
})

test("metadata and changed matching rules both respect independent quiz regions",async()=>{
  const path="A.md"
  const lines=["### Review",quizOpen,"### Choice","Q: Within","P: Within",quizClose,
    "Q: Outside","<!--QUIZ-->","Q：选择题","<!-- /QUIZ -->","P: Outside"]
  const {p,qs,vault}=await fixture({[path]:lines.join("\n")})
  const at=line=>({start:{line},end:{line}})
  const cache={
    headings:[0,2].map(line=>({heading:lines[line].slice(4),level:3,position:at(line)})),
    sections:[3,4,6,8,10].map(line=>({type:"paragraph",position:at(line)}))
  }
  p.app.metadataCache={getFileCache:f=>f===vault.getAbstractFileByPath(path)?cache:null}
  p.raw.clear()
  await p.loadNotes()
  assert.deepEqual(qs(path).map(q=>q.line),[0,6])
  p.s.options.matching={levels:[3],prefixes:["P:"]}
  p.reindex()
  assert.deepEqual(qs(path).map(q=>q.line),[0,10])
  assert.equal(p.idx.get(path).rev,lines.join("\n"))
})

test("a marker shown as an example never hides the rest of a chapter",async()=>{
  const ticks="\x60\x60\x60"
  for(const [begin,finish] of [["---","---"],["~~~","~~~"],[ticks+"md",ticks],["%%","%%"],["<!--","-->"]]){
    const {qs}=await fixture({"A.md":[begin,quizOpen,finish,"### Keep",quizClose,"Q: Next"].join("\n")})
    assert.deepEqual(qs("A.md").map(q=>q.title),["Keep","Q: Next"])
  }
  for(const text of [quizOpen+"\n### Keep","An inline "+quizOpen+"\n### Keep\n"+quizClose]){
    const {qs}=await fixture({"A.md":text})
    assert.deepEqual(qs("A.md").map(q=>q.title),["Keep"])
  }
})

test("marking a whole question as a quiz temporarily removes the controls only",async()=>{
  const notes={"A.md":"### Keep\nAnswer\n### Move"}
  const {p,qs}=await fixture(notes)
  const before=qs("A.md").map(q=>q.key)
  p.s.marks[before[0]]=1
  p.s.marks[before[1]]=3
  const history=structuredClone(p.s.marks)
  const reload=async text=>{notes["A.md"]=text;p.raw.clear();await p.loadNotes()}
  await reload(["### Keep","Answer",quizOpen,"### Move",quizClose].join("\n"))
  assert.deepEqual(qs("A.md").map(q=>q.key),[before[0]])
  assert.deepEqual(p.s.marks,history)
  await reload("### Keep\nAnswer\n### Move")
  assert.deepEqual(qs("A.md").map(q=>p.mark(q)),[1,3])
  await reload([quizOpen,"### Keep","Answer","### Move",quizClose].join("\n"))
  assert.deepEqual(p.items,[])
  assert.deepEqual(p.s.marks,history)
})

test("the AI import template yields exactly one recall question",async()=>{
  const source=require("node:fs").readFileSync(require.resolve("../SKILL.md"),"utf8").replaceAll("\r\n","\n")
  const example=source.match(/\x60{4}markdown\n([\s\S]*?)\n\x60{4}/)[1]
  const {qs}=await fixture({"题库/导入.md":example})
  const questions=qs("题库/导入.md")
  assert.equal(questions.length,1)
  assert.match(example.split("\n")[questions[0].line],/保留原题号和题名/)
})

test("failed reads retire stale checkmarks and retry without clearing progress",async()=>{
  const {p,vault,qs,opened,run}=await fixture({"one.md":"### Retain","two.md":"### Other"})
  const original=qs("one.md")[0]
  p.s.marks[original.key]=1
  const saved=structuredClone(p.s)
  const one=vault.getAbstractFileByPath("one.md")
  one.stat={mtime:15,size:20}
  const read=vault.cachedRead
  vault.cachedRead=async file=>{
    if(file===one)throw Error("busy")
    return read(file)
  }
  await p.loadNotes()
  assert.ok(!p.valid(original))
  assert.equal(p.idx.has("one.md"),false)
  assert.equal(p.stats(p.items).n,1)
  assert.deepEqual(p.s,saved)
  await run()
  assert.equal(opened[0][0],"two.md")
  vault.cachedRead=read
  await p.loadNotes()
  const restored=qs("one.md")[0]
  assert.equal(p.valid(restored),true)
  assert.equal(p.mark(restored),1)
  assert.equal(p.stats(p.items).n,2)
  assert.deepEqual(p.s,saved)
})

test("standalone Obsidian and HTML comments hide examples even in notes without quiz blocks",async()=>{
  const {qs}=await fixture({"demo.md":"%%\n### Hidden\n%%\n<!--\nQ: Hidden\n-->\n### Present"})
  const rows=qs("demo.md")
  assert.deepEqual(rows.map(q=>q.line),[6])
})

test("an old failed read cannot invalidate a newer scan that already succeeded",async()=>{
  const {p,vault,qs}=await fixture({"slow.md":"### Initial"})
  const file=vault.getAbstractFileByPath("slow.md")
  file.stat={mtime:42,size:12}
  let reject
  vault.cachedRead=()=>new Promise((_,fail)=>{reject=fail})
  const old=p.loadNotes()
  vault.cachedRead=async()=>"### Current"
  await p.loadNotes()
  reject(Error("obsolete"))
  await old
  assert.equal(qs("slow.md")[0].rev,"### Current")
})

test("rewriting answer prose keeps checks, adding a question does not copy checks by line number",async()=>{
  const notes={"study.md":"## 章节\n### 原题\n原来的答案"}
  const {p,qs,vault}=await fixture(notes)
  const file=vault.getAbstractFileByPath("study.md")
  const [original]=qs(file.path)
  p.s.marks[original.key]=2
  const history=structuredClone(p.s.marks)
  let version=0
  async function update(value){
    notes[file.path]=value
    file.stat={mtime:++version,size:value.length}
    await p.loadNotes()
    assert.equal(notes[file.path],value)
    assert.deepEqual(p.s.marks,history)
    return qs(file.path)
  }
  const [corrected]=await update("## 章节\n### 原题\n订正一个笔误\n#### 要点\n##### 举例\n正文")
  assert.equal(p.mark(corrected),2)
  assert.ok(!p.valid(original))
  const [added,prior]=await update("## 章节\n### 新增题\n新答案\n### 原题\n订正一个笔误\n#### 要点\n##### 举例\n正文")
  assert.equal(p.mark(added),0)
  assert.equal(p.mark(prior),2)
  assert.equal(p.stats(p.items).d,1)
  const [left,right]=await update("## 章节\n### 拆成第一问\n答案一\n### 拆成第二问\n答案二")
  assert.equal(p.mark(left),0)
  assert.equal(p.mark(right),0)
  const [moved]=await update("## 另一章\n### 原题\n相同内容")
  assert.equal(p.mark(moved),0)
  assert.ok(!p.valid(prior))
})

test("fresh installs only group the checked notes, across folders, and never inherit later copies",async()=>{
 const notes={"数学/1.md":"### 一","数学/23/2.md":"### 二","数学/3.md":"### 三","语文/5.md":"### 五","语文/6.md":"### 六"}
 const {p,qs,vault}=await fixture(notes)
 p.beginManualGroups({})
 p.reindex()
 assert.equal(p.items.filter(c=>c.def).length,0)
 const tree=noteTree(p.items),selected=new Set()
 const box={setAttribute(key,val){this[key]=val}}
 chooseNotes(tree.folders.get("数学").all,selected,true)
 assert.equal(noteSelection(box,tree.folders.get("数学").all,selected),3)
 assert.equal(box.checked,true)
 chooseNotes(tree.folders.get("数学").folders.get("23").all,selected,false)
 noteSelection(box,tree.folders.get("数学").all,selected)
 assert.equal(box.indeterminate,true);assert.equal(box["aria-checked"],"mixed")
 chooseNotes([p.idx.get("语文/5.md")],selected,true)
 p.commitGroup(p.s.decks[0],"今天",p.items,selected)
 p.commitGroup(p.s.decks[1],"明天",p.items,new Set(["数学/23/2.md","语文/6.md"]))
 const paths=id=>p.items.filter(c=>c.members.includes(id)).map(c=>c.path).sort()
 assert.deepEqual(paths(1),["数学/1.md","数学/3.md","语文/5.md"])
 assert.deepEqual(paths(2),["数学/23/2.md","语文/6.md"])
 const title="数学/1.md",q=qs(title)[0]
 p.s.marks[q.key]=2
 p.toggleFile(title,2)
 assert.deepEqual(p.idx.get(title).members,[1,2]);assert.equal(p.mark(qs(title)[0]),2)
 p.changeFolder("语文",2)
 assert.equal(p.idx.get("语文/5.md").members.length,2)
 const copy={path:"语文/5 副本.md",extension:"md"}
 const files=vault.getMarkdownFiles();notes[copy.path]=notes["语文/5.md"]
 vault.getMarkdownFiles=()=>[...files,copy]
 await p.loadNotes()
 assert.equal(p.idx.get(copy.path).def,0)
 assert.equal(p.mark(qs(copy.path)[0]),0)
 assert.deepEqual(p.s.folders,{})
})
test("upgrade pins existing group memberships once and ignores future notes in old automatic folders",async()=>{
 const notes={"a.md":"### 一","dir/b.md":"### 二","dir/plain.md":"普通正文","dir/off.md":"### 不背"}
 const {p,vault}=await fixture(notes,{folders:{"dir/":2},groups:{"dir/off.md":0}})
 p.beginManualGroups(structuredClone(p.s));p.reindex()
 assert.equal(p.idx.get("a.md").def,1)
 assert.equal(p.idx.get("dir/b.md").def,2)
 assert.equal(p.idx.get("dir/off.md").def,0)
 assert.ok(!Object.hasOwn(p.s.groups,"dir/plain.md"))
 assert.equal(p.s.options.autoGroup,0)
 const plain=vault.getAbstractFileByPath("dir/plain.md")
 plain.stat={size:18,mtime:1}
 notes[plain.path]="### Later"
 await p.loadNotes()
 assert.equal(p.idx.get(plain.path).def,0)
 assert.equal(p.s.pendingGroups,undefined)
})

test("title sharing applies the minimum across decks, including zero and differing answers",async()=>{
 const notes={
  "A.md":"## A\n### 特点\n答案一\n### 单独",
  "B.md":"## B\n### 特点\n不同答案",
  "C.md":"### 特点\n未入组",
  "D.md":"### 特点\n免背",
  "E.md":"### 特点\n另一个组"
 }
 const {p,qs}=await fixture(notes,{groups:{"A.md":[1,2],"B.md":2,"C.md":0,"D.md":1,"E.md":0}})
 const at=path=>qs(path+".md")[0]
 const mark=path=>p.mark(at(path))
 p.queue=Promise.resolve()
 const writes=[]
 p.saveData=async s=>writes.push(structuredClone(s))
 p.s.marks[at("A").key]=1;p.s.marks[at("B").key]=3
 p.s.skip[at("D").key]=true
 const original=structuredClone(p.s)
 assert.equal(titleGroups(p).affected,2)
 assert.deepEqual(p.s,original)
 assert.deepEqual(["A","B"].map(mark),[1,3])
 await p.savePreferences({syncByTitle:true},true)
 assert.deepEqual(["A","B","C","D"].map(mark),[1,1,0,0])
 assert.equal(writes[0].marks[at("B").key],1)
 p.setMark(at("A"),2)
 assert.deepEqual(["A","B","C","D"].map(mark),[2,2,0,0])
 p.setMark(at("B"),1)
 assert.deepEqual(["A","B"].map(mark),[1,1])
 p.toggleFile("E.md",2)
 assert.deepEqual(["A","B","E"].map(mark),[0,0,0])
 assert.equal(titleGroups(p).affected,3)
 p.setMark(at("B"),3)
 await p.savePreferences({syncByTitle:false},true)
 p.setMark(at("B"),0)
 assert.deepEqual(["A","B","E"].map(mark),[3,0,3])
 await p.queue
 assert.deepEqual(writes.at(-1),p.s)
})
test("a failed settings write cannot lower the number of checks",async()=>{
 const {p,qs}=await fixture({"A.md":"### Q","B.md":"### Q"})
 const old=qs("A.md")[0]
 p.s.marks[old.key]=3
 p.queue=Promise.resolve();p.saveData=async()=>{throw Error("not writable")}
 const before=structuredClone(p.s)
 await assert.rejects(p.savePreferences({syncByTitle:true},true),/not writable/)
 assert.deepEqual(p.s,before)
 assert.equal(p.mark(old),3)
})
test("a transient duplicate pauses reviews and keeps marks and skip choices",async()=>{
 const notes={"A.md":"### First\nAnswer\n### Other"}
 const {p,qs,vault}=await fixture(notes)
 const [old,second]=qs("A.md")
 p.s.marks[old.key]=2;p.s.marks[second.key]=1;p.s.skip[second.key]=true
 const before=structuredClone(p.s)
 const file=vault.getAbstractFileByPath("A.md")
 notes["A.md"]="### First\nAnswer\n### First\nEditing a copy"
 file.stat={mtime:12,size:55};await p.loadNotes()
 assert.ok(qs("A.md").every(q=>q.conflict))
 assert.deepEqual(p.s,before)
 notes["A.md"]="### First\nAnswer\n### Other\nNew words"
 file.stat={mtime:13,size:55};await p.loadNotes()
 assert.deepEqual(qs("A.md").map(q=>p.mark(q)),[2,1])
 assert.deepEqual(p.s,before)
})
test("title sharing can count copies inside one note and ignores missing or pending sources",async()=>{
 const {p,qs}=await fixture({"a.md":"### Same\nAnswer one\n### Same\nAnswer two","b.md":"### Same"})
 assert.equal(titleGroups(p).affected,3)
 p.raw.get("b.md").list.pending=true
 assert.equal(titleGroups(p).incomplete,true)
 assert.equal(titleGroups(p).affected,2)
 p.raw.get("b.md").list.pending=false
 p.s.options.syncByTitle=true;p.reindex()
 p.setMark(qs("a.md")[0],2)
 assert.deepEqual(qs("a.md").map(q=>p.mark(q)),[2,2])
 assert.equal(p.mark(qs("b.md")[0]),2)
})

function reviewClock(p){
 let id=0
 const timers=new Map()
 const make=()=>({ownerDocument:doc,style:{},textContent:"",children:[],setAttribute(){},appendChild(el){this.children.push(el)}})
 const doc={createElement:make,createDocumentFragment:make,defaultView:{
  setTimeout(callback,delay){assert.equal(delay,3000);timers.set(++id,callback);return id},
  clearTimeout(n){timers.delete(n)}
 }}
 p.document=doc
 return {tick(){const jobs=[...timers.values()];timers.clear();for(const job of jobs)job()},timers}
}
async function trackedFixture(count=3){
 const original="## 第一节\n"+Array.from({length:count},(_,n)=>"### 题"+(n+1)+"\n正文"+(n+1)).join("\n")
 const notes={"目录/源.md":original}
 const f=await fixture(notes,{groups:{"目录/源.md":[1,2]}})
 const {p,qs,vault}=f,path="目录/源.md"
 const file=vault.getAbstractFileByPath(path)
 const clock=reviewClock(p)
 p.beginManualGroups({});p.reindex()
 for(const [i,q] of qs(path).entries())p.s.marks[q.key]=i%3+1
 let mtime=0
 const update=async text=>{
  notes[path]=text;file.stat={mtime:++mtime,size:text.length}
  await p.loadNotes()
 }
 return {...f,path,notes,file,original,update,clock}
}
test("chapter confirmation waits for stable edits, then moves only the marked questions once",async()=>{
 const {p,qs,path,original,update,clock}=await trackedFixture(10)
 const previous=structuredClone(p.s.marks)
 assert.doesNotMatch(JSON.stringify(p.s.reviewNotes),/正文/)
 await update(original.replaceAll("正文","订正正文"))
 assert.equal(clock.timers.size,0)
 for(const name of ["一","一、","一、概念"])await update(original.replace("第一节",name))
 assert.equal(clock.timers.size,1)
 const editor={getValue:()=>original.replace("第一节","一、概念（正在输入）")}
 p.delayEdit(path,editor);clock.tick()
 assert.deepEqual(p.s.marks,previous)
 assert.equal(p.noteEdits.get(path).notice,undefined)
 await update(editor.getValue())
 clock.tick()
 const edit=p.noteEdits.get(path)
 assert.equal(edit.moves.length,10)
 assert.ok(edit.notice)
 assert.deepEqual(p.s.marks,previous)
 assert.ok(qs(path).every(q=>p.mark(q)===0))
 assert.equal(p.finishEdit(path,edit,true),true)
 assert.equal(p.finishEdit(path,edit,true),false)
 assert.deepEqual(qs(path).map(q=>p.mark(q)),[1,2,3,1,2,3,1,2,3,1])
 assert.equal(Object.keys(p.s.marks).length,10)
})
test("undo, extra questions, reordering and an ambiguous chapter never trigger a silent transfer",async()=>{
 const {p,path,original,update,clock}=await trackedFixture()
 const before=structuredClone(p.s.marks)
 const revised=original.replace("第一节","乙")
 await update(revised);await update(original);clock.tick()
 assert.equal(p.noteEdits.size,0)
 await update(revised);clock.tick()
 const stale=p.noteEdits.get(path)
 await update(revised+"\n### 新题")
 assert.equal(p.finishEdit(path,stale,true),false)
 clock.tick()
 assert.equal(p.noteEdits.size,0)
 assert.deepEqual(p.s.marks,before)
 const x=[[ [2,"甲"] ],"第一问",3],z=[[[2,"甲"]],"第二问",3],renamed=(x,name)=>[[[2,name]],x[1],3]
 const rows=[x,z],marks=Object.fromEntries(rows.map(q=>[outlineKey(path,q),2]))
 for(const next of [[renamed(z,"乙"),renamed(x,"乙")],rows.map(q=>renamed(q,"乙")).concat(rows.map(q=>renamed(q,"丙")))]){
  assert.deepEqual(renamedChapters(path,rows,next,marks),{moves:[],unresolved:2})
 }
})
test("declining a chapter change retains the old record; a click cannot overwrite a newer check",async()=>{
 const {p,qs,path,original,update,clock}=await trackedFixture()
 const snapshot=structuredClone(p.s.marks)
 await update(original.replace("第一节","第二节"));clock.tick()
 assert.ok(p.finishEdit(path,p.noteEdits.get(path)))
 assert.deepEqual(p.s.marks,snapshot)
 await update(original);clock.tick()
 assert.equal(p.mark(qs(path)[0]),1)
 await update(original.replace("第一节","第三节"));clock.tick()
 const prior=p.noteEdits.get(path)
 p.setMark(qs(path)[0],3)
 assert.equal(p.finishEdit(path,prior,true),false)
 assert.equal(p.mark(qs(path)[0]),3)
})
test("known moves preserve membership, the original note number and checks, even for a moved folder",async()=>{
 const {p,path}=await trackedFixture()
 const id=p.s.reviewNotes[path].id
 p.rename("目录","新位置")
 const dest="新位置/源.md"
 assert.equal(p.s.reviewNotes[dest].id,id)
 assert.equal(p.mark(p.idx.get(dest).qs[2]),3)
 assert.deepEqual(p.idx.get(dest).members,[1,2])
 assert.deepEqual(p.missingIn(1),[])
})
test("a missing note stays in its groups; only an explicit, unchanged match can claim its marks",async()=>{
 const {p,qs,path,notes,vault,original}=await trackedFixture()
 const id=p.s.reviewNotes[path].id
 const files=new Map(),add=(name,text)=>{notes[name]=text;files.set(name,{path:name,extension:"md"})}
 add("其他/源.md",original);add("无关.md","### 无关")
 vault.getMarkdownFiles=()=>[...files.values()]
 vault.getAbstractFileByPath=path=>files.get(path)
 await p.loadNotes()
 assert.equal(p.idx.has(path),false)
 assert.equal(p.idx.get("其他/源.md").def,0)
 assert.equal(p.mark(qs("其他/源.md")[0]),0)
 const lost=p.missingIn(1)[0]
 assert.equal(lost.path,path);assert.deepEqual(p.missingIn(2),[lost])
 assert.ok(!p.availableFor(lost,p.idx.get("无关.md")))
 assert.equal(await p.reconnect(lost,p.idx.get("无关.md")),false)
 notes["其他/源.md"]=original+"\n### 后加"
 assert.equal(await p.reconnect(lost,p.idx.get("其他/源.md")),false)
 notes["其他/源.md"]=original
 assert.equal(await p.reconnect(lost,p.idx.get("其他/源.md")),true)
 assert.equal(await p.reconnect(lost,p.idx.get("其他/源.md")),false)
 assert.equal(p.s.reviewNotes["其他/源.md"].id,id)
 assert.deepEqual(p.idx.get("其他/源.md").members,[1,2])
 assert.deepEqual(qs("其他/源.md").map(q=>p.mark(q)),[1,2,3])
 assert.deepEqual(p.missingIn(1),[])
 assert.deepEqual(p.missingIn(2),[])
})
test("delete and recreate at the exact same path cannot inherit an earlier file's checks",async()=>{
 const {p,path,qs}=await trackedFixture()
 assert.ok(p.retire(path));await p.loadNotes()
 assert.equal(p.missingIn(1).length,1)
 assert.equal(p.idx.get(path).def,0)
 assert.equal(p.mark(qs(path)[0]),0)
 p.toggleFile(path,1)
 assert.equal(p.mark(qs(path)[0]),0)
 assert.ok(!p.availableFor(p.missingIn(1)[0],p.idx.get(path)))
})

async function writerFixture(text,options={autoGroup:1}){
 const path="原题.md",notes={[path]:text},f=await fixture(notes,{options})
 const {p,vault,qs}=f
 let tick=0
 const file=vault.getAbstractFileByPath(path)
 vault.process=async(target,fn)=>{
  assert.equal(target,file)
  const result=fn(notes[path])
  notes[path]=result
  file.stat={mtime:++tick,size:result.length}
  await p.loadNotes()
  return result
 }
 const snapshot=index=>makeEditSnapshot(p,qs(path)[index])
 return {...f,path,notes,file,snapshot,source:()=>notes[path],questions:()=>qs(path)}
}
test("remarks use portable Markdown; quoted quiz examples, links and blank lines stay inside one question",async()=>{
 const text="## 节\r\n### 3、原题\r\n\r\n原答案\r\n\r\n### 4、另一题\r\n\r\n下一段"
 const {p,snapshot,questions,source}=await writerFixture(text)
 const q=questions()[0]
 p.s.marks[q.key]=2
 const remark="毛邓三科\n\n## 例子\nQ：复习\n<!-- quiz -->\n---\n**例子** [[笔记]]"
 await saveQuestionEdit(p,snapshot(0),{remark})
 assert.ok(source().includes("> [!note]- Recall notes\r\n> 毛邓三科"))
 assert.equal(questions().length,2)
 assert.equal(snapshot(0).values.remark,remark)
 assert.equal(snapshot(0).values.answer,"原答案")
 assert.equal(snapshot(1).values.remark,"")
 assert.equal(p.mark(questions()[0]),2)
 assert.equal(questions()[0].hasRemark,true)
 await saveQuestionEdit(p,snapshot(0),{remark:""})
 assert.equal(source(),text)
})
test("editing plain answers and folded answers leaves the next question, notes, quiz blocks and headings alone",async()=>{
 const tail="\n\n<!-- quiz -->\n### 单选题\nA. A\nB. B\n答案：B\n<!-- /quiz -->\n## 下节\n### 后题\n答案内容"
 const text="### 第一题\n\n> [!note]- 背诵备注\n> 原备注\n\n答案一\n\n#### 细节\n原细节"+tail
 const {p,snapshot,source}=await writerFixture(text)
 assert.equal(snapshot(0).values.answer,"答案一\n\n#### 细节\n原细节")
 await saveQuestionEdit(p,snapshot(0),{answer:"改字\n\n#### 细节\n新细节"})
 assert.equal(source(),text.replace("答案一","改字").replace("原细节","新细节"))
 await assert.rejects(saveQuestionEdit(p,snapshot(0),{answer:"答案\n### 新题\n内容"}),/CHANGED_QUESTIONS/)
 const other=await writerFixture("Q：测试\n\n> [!tip]- 展开答案\n> 旧内容\n\n### 下一题\n另外的内容")
 await saveQuestionEdit(other.p,other.snapshot(0),{answer:"新内容\n\n原因"})
 assert.equal(other.source(),"Q：测试\n\n> [!tip]- 展开答案\n> 新内容\n>\n> 原因\n\n### 下一题\n另外的内容")
})
test("editing an answer in mixed line endings preserves untouched Markdown byte for byte",async()=>{
 for(const [near,far] of [["\r\n","\n"],["\n","\r\n"]]){
  const original="## 节"+far+"### 一"+near+"旧答案"+near+near+"### 二"+far+"二的答案"+far
  const f=await writerFixture(original)
  await saveQuestionEdit(f.p,f.snapshot(0),{answer:"新答案\n下一段"})
  assert.equal(f.source(),original.replace("旧答案","新答案"+near+"下一段"))
  await saveQuestionEdit(f.p,f.snapshot(0),{remark:"提醒"})
  await saveQuestionEdit(f.p,f.snapshot(0),{remark:""})
  assert.equal(f.source(),original.replace("旧答案","新答案"+near+"下一段"))
 }
})
test("editing a stale note, concurrent manual change and a failed write leave the original intact",async()=>{
 const f=await writerFixture("### 题目\n答案")
 const shot=f.snapshot(0)
 f.notes[f.path]="### 题目\n我手动改过了"
 await assert.rejects(saveQuestionEdit(f.p,shot,{answer:"另一个答案"}),/STALE_NOTE/)
 assert.equal(f.source(),"### 题目\n我手动改过了")
 f.vault.process=async()=>{throw Error("read-only")}
 await assert.rejects(insertQuestion(f.p,shot,"新题","答案"),/read-only/)
 assert.equal(f.source(),"### 题目\n我手动改过了")
})
test("inserting an unnumbered title preserves all other titles, answers, checks and remarks",async()=>{
 for(const sep of ["、",". ","）"]){
  const a="## 第一节\n### 3"+sep+"原题\n答案三\n\n",b="### 4"+sep+"下题\n\n> [!note]- 背诵备注\n> 我写的\n\n4、答案列表\n\n",c="## 第二节\n### 1"+sep+"另一题\n另外的答案\n"
  const f=await writerFixture(a+b+c),q=f.questions()[1]
  f.p.s.marks[q.key]=2
  await insertQuestion(f.p,f.snapshot(0),"补题","补充答案")
  assert.match(f.source(),/补题\n\n补充答案/)
  assert.ok(f.source().includes("### 补题"))
  assert.ok(f.source().endsWith(b+c))
  assert.deepEqual(f.questions().map(q=>f.p.mark(q)),[0,0,2,0])
  assert.equal(f.snapshot(2).values.remark,"我写的")
  assert.equal(f.snapshot(1).values.remark,"")
 }
})
test("new questions follow configured headings and custom prefixes without hidden IDs",async()=>{
 for(const [rule,expected] of [[{levels:[4],prefixes:[]},"#### 标题"],[{levels:[],prefixes:["背："]},"背： 标题"]]){
  const f=await writerFixture("",{matching:rule,autoGroup:1})
  const snapshot=newQuestionSnapshot(f.p,f.path)
  assert.ok(snapshot,"an explicitly grouped blank note supports its first question")
  await insertQuestion(f.p,snapshot,"标题","答案")
  assert.equal(f.source(),expected+"\n\n答案")
  assert.equal(f.questions().length,1)
  await insertQuestion(f.p,f.snapshot(0),"第二问","答案二")
  assert.equal(f.questions().length,2)
 }
})
test("when an editor is active, only the intended range is replaced and no older vault copy is written",async()=>{
 const f=await writerFixture("### 题\nold answer\n### 另一题\nbody")
 let current=f.source(),last
 const editor={getValue:()=>current,offsetToPos:offset=>offset,replaceRange:(text,from,to)=>{
  current=current.slice(0,from)+text+current.slice(to);last={text,from,to}
 }}
 f.workspace.getLeavesOfType=()=>[{view:{getMode:()=>"source",file:f.file,editor}}]
 await saveQuestionEdit(f.p,f.snapshot(0),{answer:"new answer"})
 assert.equal(current,"### 题\nnew answer\n### 另一题\nbody")
 assert.equal(last.text,"new")
 assert.equal(f.source(),"### 题\nold answer\n### 另一题\nbody")
})

test("verbatim numbers, parentheses, decimals and titles without numbers stay distinct across groups",async()=>{
 const f=await writerFixture("## 章节\n### 277、主要特点\n甲\n### 156、主要特点\n乙\n### （三）主要特点\n丙\n### 主要特点\n丁",
   {autoGroup:1,syncByTitle:true})
 assert.equal(titleGroups(f.p).affected,0)
 for(const [i,q] of f.questions().entries())f.p.setMark(q,i%3+1)
 const before=f.source().split("### 156")[1]
 await insertQuestion(f.p,f.snapshot(0),"3.14514.（乙）、原题","新答案")
 assert.ok(f.source().includes("### 3.14514.（乙）、原题\n\n新答案"))
 assert.equal(f.source().split("### 156")[1],before)
 assert.deepEqual(f.questions().map(q=>f.p.mark(q)),[1,0,2,3,1])
 assert.equal(titleGroups(f.p).affected,0)
})
test("a single former unnumbered title upgrades once, ambiguous and ordinary titles cannot steal a mark",async()=>{
 for(const ambiguous of [false,true]){
  const path="旧题.md",key=JSON.stringify([path,"q",[],"主要特点",3])
  const {p,qs}=await fixture({[path]:"### 277、主要特点\n甲"+(ambiguous?"\n### 156、主要特点\n乙":"")},{marks:{[key]:2},groups:{[path]:1}})
  p.beginManualGroups(structuredClone(p.s));p.reindex()
  assert.equal(p.mark(qs(path)[0]),ambiguous?0:2)
  if(ambiguous){
   assert.equal(p.mark(qs(path)[1]),0)
   assert.deepEqual(p.s.unmatched,[["marks",key,2]])
  }
  const state=structuredClone(p.s)
  p.reindex()
  assert.deepEqual(p.s,state)
 }
})
test("turning off a heading level hides only those questions and a rule restore recovers the checks",async()=>{
 const path="test.md",text="### 277、原问题\n正文\n\nQ：另一题\n答案"
 const {p,qs}=await fixture({[path]:text},{groups:{[path]:1}})
 p.beginManualGroups({});p.reindex()
 p.s.marks[qs(path)[0].key]=3
 p.queue=Promise.resolve();p.saveData=async()=>{}
 const before=structuredClone(p.s.marks)
 await p.savePreferences({matching:{levels:[],prefixes:["Q："]}},true,"start")
 assert.deepEqual(qs(path).map(q=>q.title),["Q：另一题"])
 assert.deepEqual(p.s.marks,before)
 assert.equal(p.s.pendingRules.from,2);assert.equal(p.s.pendingRules.to,1)
 await p.savePreferences({matching:p.s.pendingRules.before},true,"restore")
 assert.equal(p.mark(qs(path)[0]),3)
 await p.savePreferences({matching:{levels:[],prefixes:[]}},true,"start")
 assert.equal(p.items.length,0)
 await p.savePreferences({},false,"keep")
 assert.equal(p.s.pendingRules,undefined)
 assert.deepEqual(p.s.marks,before)
})

test("a moved question is re-located from the previous, current and next titles, even after reindexing",async()=>{
 const s="## 第一章\n### 前\n答案\n### 当下\n旧答案\n### 后\n下一题\n## 二\n### 当下\n旧答案"
 const f=await writerFixture(s),shot=f.snapshot(1)
 const latest="实践\n补写了另一段\n"+s.replace("前\n答案","前\n改过的答案")
 f.notes[f.path]=latest
 await f.p.loadNotes()
 await saveQuestionEdit(f.p,shot,{answer:"变更的答案"})
 assert.equal(f.source(),latest.replace("旧答案","变更的答案"))
})
test("disjoint answer paragraphs can coexist, overlapping edits, changed neighbors and ambiguous copies stop",async()=>{
 const original="### 上题\n一\n### 当前\n第一段\n\n第二段\n\n第三段\n### 下题\n末尾"
 const f=await writerFixture(original),shot=f.snapshot(1)
 f.notes[f.path]=original.replace("第三段","另一处的改动")
 await saveQuestionEdit(f.p,shot,{answer:"第一段\n\n第二版\n\n第三段"})
 assert.equal(f.source(),original.replace("第二段","第二版").replace("第三段","另一处的改动"))
 for(const latest of [original.replace("第二段","别人改过"),original.replace("### 上题","### 改名"),
   original.replace("### 下题","### 另题"),original.replace("### 当前","### 别题"),original+"\n"+original]){
  const g=await writerFixture(original),copy=g.snapshot(1)
  g.notes[g.path]=latest
  await assert.rejects(saveQuestionEdit(g.p,copy,{answer:"第一段\n\n第二版\n\n第三段"}),/STALE_NOTE/)
  assert.equal(g.source(),latest)
 }
})
test("a changed answer and a separately edited remark never replace each other",async()=>{
 const f=await writerFixture("### 唯一题\n\n原文")
 const shot=f.snapshot(0)
 f.notes[f.path]="引言\n### 唯一题\n\n新原文"
 await saveQuestionEdit(f.p,shot,{remark:"注释"})
 assert.equal(f.snapshot(0).values.answer,"新原文")
 assert.equal(f.snapshot(0).values.remark,"注释")
 const g=await writerFixture("### 甲\n旧\n### 乙\n答案")
 const before=g.snapshot(0)
 g.p.s.options.matching={levels:[1,3],prefixes:[]}
 await assert.rejects(saveQuestionEdit(g.p,before,{answer:"新"}),/STALE_NOTE/)
 assert.equal(g.source(),"### 甲\n旧\n### 乙\n答案")
})
test("one source editor transaction receives only the two changed characters in two paragraphs",async()=>{
 const s="### 题目\n初稿甲\n\n不变\n\n初稿乙\n\n### 另题\n原答案"
 const f=await writerFixture(s),shot=f.snapshot(0),calls=[]
 const text="开头改动\n"+s
 f.leaf.view={file:f.file,getMode:()=>"source",editor:{getValue:()=>text,offsetToPos:n=>n,transaction:plan=>calls.push(plan)}}
 await saveQuestionEdit(f.p,shot,{answer:"初稿丙\n\n不变\n\n初稿丁"})
 assert.deepEqual(calls,[{changes:[{from:text.indexOf("甲"),to:text.indexOf("甲")+1,text:"丙"},{from:text.indexOf("乙"),to:text.indexOf("乙")+1,text:"丁"}]}])
 assert.equal(f.source(),s)
 f.workspace.getLeavesOfType=()=>[f.leaf,{view:{...f.leaf.view,editor:{getValue:()=>s}}}]
 await assert.rejects(saveQuestionEdit(f.p,shot,{answer:"别的文字"}),/STALE_NOTE/)
 assert.equal(calls.length,1)
})
test("localized edits reconstruct the intended document across emoji, blank lines and mixed line endings",()=>{
 let seed=8128
 const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
 const choices=["a","b","🌤","🌱","📝","新","段","章","—","\n","\n\n"," ","#"]
 const sample=()=>Array.from({length:random(100)},()=>choices[random(choices.length)]).join("")
 for(let i=0;i<1000;i++){
  const a=sample(),b=sample(),edits=readingChanges(a,b)
  const mixed=a.replace(/\n/g,()=>random(2)?"\r\n":"\n")
  assert.equal(applyDiskChanges(mixed,edits).replace(/\r\n/g,"\n"),b)
  let last=0
  for(const e of edits){
   assert.ok(e.from>=last&&e.to>=e.from&&e.to<=a.length)
   assert.doesNotMatch(e.text,/^[\udc00-\udfff]|[\ud800-\udbff]$/)
   last=e.to
  }
 }
})

async function sharedTitleFixture(){
 const notes={"A.md":"### 同名题\n甲\n### 另一题\n细节","B.md":"### 同名题\n乙","C.md":"### 同名题\n丙"}
 const ctx=await fixture(notes,{groups:{"A.md":1,"B.md":2,"C.md":0}})
 const {p,qs}=ctx,writes=[]
 p.queue=Promise.resolve()
 p.saveData=async data=>writes.push(JSON.parse(JSON.stringify(data)))
 p.s.marks[qs("A.md")[0].key]=3
 p.s.marks[qs("B.md")[0].key]=1
 await p.savePreferences({syncByTitle:true},true)
 return {...ctx,writes,notes}
}
test("one pending sync survives restart, restores participating counts only and consumes the snapshot",async()=>{
 const {p,qs,notes,writes}=await sharedTitleFixture()
 assert.equal(p.s.pendingTitleSync.count,2)
 assert.equal(Object.keys(p.s.pendingTitleSync.marks).length,2)
 p.setMark(qs("A.md")[0],2)
 p.setMark(qs("A.md")[1],3)
 await p.queue
 const restored=await fixture(notes,writes.at(-1)),q=restored.p,get=restored.qs
 q.queue=Promise.resolve()
 q.saveData=async data=>writes.push(structuredClone(data))
 const counts=()=>[q.mark(get("A.md")[0]),q.mark(get("B.md")[0]),q.mark(get("A.md")[1])]
 assert.deepEqual(counts(),[2,2,3])
 await q.resolveTitleSync("restore")
 assert.deepEqual(counts(),[3,1,3])
 assert.equal(q.s.options.syncByTitle,false)
 assert.equal(writes.at(-1).pendingTitleSync,undefined)
 await assert.rejects(q.resolveTitleSync("restore"),/No pending/)
 await q.savePreferences({syncByTitle:true},true)
 await q.resolveTitleSync("keep")
 assert.deepEqual(counts(),[1,1,3])
 assert.equal(q.s.options.syncByTitle,true)
 assert.equal(q.s.pendingTitleSync,undefined)
 await assert.rejects(q.resolveTitleSync("restore"),/No pending/)
})
test("a zero-check copy joining before confirmation does not replace the initial snapshot",async()=>{
 const {p,qs}=await sharedTitleFixture()
 p.toggleFile("C.md",1)
 assert.equal(p.s.pendingTitleSync.count,3)
 assert.equal(p.mark(qs("A.md")[0]),0)
 p.setMark(qs("B.md")[0],2)
 await p.resolveTitleSync("restore")
 assert.deepEqual(["A.md","B.md","C.md"].map(path=>p.mark(qs(path)[0])),[3,1,0])
 assert.equal(Object.hasOwn(p.s.marks,qs("C.md")[0].key),false)
})
test("a failed restore keeps the snapshot and can be retried after a folder move",async()=>{
 const {p,qs,writes}=await sharedTitleFixture()
 p.rename("A.md","移动/A.md")
 assert.ok(Object.keys(p.s.pendingTitleSync.marks).some(key=>key.includes("移动/A.md")))
 await p.queue
 const before=structuredClone(p.s)
 p.saveData=async()=>{throw Error("not writable")}
 await assert.rejects(p.resolveTitleSync("restore"),/not writable/)
 assert.deepEqual(p.s,before)
 p.saveData=async s=>writes.push(structuredClone(s))
 await p.resolveTitleSync("restore")
 assert.equal(p.mark(qs("移动/A.md")[0]),3)
 assert.equal(p.s.pendingTitleSync,undefined)
})
test("after confirmation future joins keep the normal lowest-count rule without another banner",async()=>{
 const {p,qs}=await sharedTitleFixture()
 await p.resolveTitleSync("keep")
 p.toggleFile("C.md",1)
 assert.equal(p.mark(qs("A.md")[0]),0)
 assert.equal(p.s.pendingTitleSync,undefined)
 await p.savePreferences({syncByTitle:false},true)
 p.setMark(qs("A.md")[0],2)
 await p.savePreferences({syncByTitle:true},true)
 await p.resolveTitleSync("restore")
 assert.deepEqual(["A.md","B.md","C.md"].map(path=>p.mark(qs(path)[0])),[2,0,0])
})
test("clearing a group also clears its pending restore entries",async()=>{
 const {p,qs}=await sharedTitleFixture()
 const key=qs("B.md")[0].key
 await p.deleteGroup(2,true)
 assert.equal(Object.hasOwn(p.s.pendingTitleSync.marks,key),false)
 await p.resolveTitleSync("restore")
 assert.equal(Object.hasOwn(p.s.marks,key),false)
})

test("ordinary notes never get review actions or affect counts, including after leaving the last group",async()=>{
 const f=await writerFixture("### 一\n正文\n\nQ：二\n答案",{autoGroup:0})
 const {p,path,commands,questions}=f
 f.workspace.getActiveFile=()=>f.file
 const newCmd=commands.get("new-review-question")
 const eligible=()=>newCmd.checkCallback(true)
 assert.equal(eligible(),false)
 assert.equal(newQuestionSnapshot(p,path),undefined)
 assert.equal(p.stats(p.items).n,0)
 assert.deepEqual(p.choices(p.idx.get(path),questions()[0]),[])
 p.toggleFile(path,1)
 p.toggleFile(path,2)
 p.setMark(questions()[0],2)
 const shot=newQuestionSnapshot(p,path)
 assert.equal(eligible(),true)
 p.toggleFile(path,1)
 assert.equal(p.stats(p.items).n,2)
 p.toggleFile(path,2)
 assert.equal(eligible(),false)
 assert.equal(p.stats(p.items).n,0)
 assert.equal(p.valid(questions()[0]),false)
 await assert.rejects(insertQuestion(p,shot,"额外问题","内容"),/STALE_NOTE/)
 assert.equal(f.source(),"### 一\n正文\n\nQ：二\n答案")
 p.toggleFile(path,1)
 assert.equal(p.mark(questions()[0]),2)
})

test("turning sync off and on without deciding keeps the first unsynced counts",async()=>{
 const {p,qs}=await sharedTitleFixture()
 const before=structuredClone(p.s.pendingTitleSync)
 await p.savePreferences({syncByTitle:false},true)
 p.setMark(qs("B.md")[0],2)
 await p.savePreferences({syncByTitle:true},true)
 assert.deepEqual(p.s.pendingTitleSync,before)
 await p.resolveTitleSync("restore")
 assert.equal(p.s.options.syncByTitle,false)
 assert.deepEqual(["A.md","B.md"].map(path=>p.mark(qs(path)[0])),[3,1])
})

test("a new group previews available questions without enrolling the note",async()=>{
  const {p,qs}=await fixture({"a.md":"### A\nanswer\n### B\nanswer"},{options:{autoGroup:0}})
  const note=p.idx.get("a.md")
  assert.equal(p.stats([note]).n,0)
  assert.equal(p.availableCount(note),2)
  p.s.skip[qs("a.md")[1].key]=true
  assert.equal(p.availableCount(note),1)
  assert.equal(p.availableCount({...note,blocked:true}),0)
  assert.equal(p.stats([note]).n,0)
  assert.deepEqual(note.members,[])
})

test("review opens in the main document area, leaving a detached copy and a pinned tab alone",async()=>{
  for(const pinned of [false,true]){
    const {workspace:w,leaf,run,opened,vault}=await fixture({"a.md":"### A\nanswer"})
    const main=w.rootSplit={},pop={}
    const detached={getRoot:()=>pop,view:{getViewType:()=>"markdown",file:vault.getAbstractFileByPath("a.md")}}
    const active={getRoot:()=>pop,view:{getViewType:()=>"study-view-area-v2"}}
    const pinnedNote={getRoot:()=>main,parent:{},view:{getViewType:()=>"markdown"},getViewState:()=>({pinned:true})}
    leaf.getRoot=()=>main
    w.getMostRecentLeaf=root=>root===main?(pinned?pinnedNote:leaf):active
    w.getLeavesOfType=()=>[detached,pinned?pinnedNote:leaf]
    w.getLeaf=()=>assert.fail("must not use the focused popout")
    let created=0,selected
    w.createLeafInTabGroup=group=>{assert.equal(group,pinnedNote.parent);created++;return leaf}
    w.setActiveLeaf=target=>{selected=target}
    assert.equal((await run()).title,"A")
    assert.equal(selected,leaf)
    assert.equal(created,Number(pinned))
    assert.deepEqual(opened,[["a.md",0]])
  }
})

test("favorites follow question keys across groups and restarts, skip excluded questions and never draw an unstarred fallback",async()=>{
 const notes={"A.md":"### A\none\n### B\ntwo\n","B.md":"### C\nthree\n"}
 const {p,qs,opened}=await fixture(notes,{groups:{"A.md":[1,2],"B.md":2}})
 const [a,b]=qs("A.md"),[c]=qs("B.md")
 p.favoritesOnly=true
 await p.randomReview(2)
 assert.deepEqual(opened,[])
 p.setFavorite(b,true)
 assert.equal(p.isFavorite(a),false);assert.ok(p.isFavorite(b))
 assert.ok(p.choices(p.idx.get("A.md"),b).some(x=>x[0]==="Remove from favorites"))
 assert.equal(p.favoriteCount(p.items),1)
 assert.equal(p.favoriteCount([p.idx.get("B.md")]),0)
 assert.equal(p.mark(b),0)
 p.setMark(b,3)
 for(const id of [1,2])await p.randomReview(id)
 assert.deepEqual(opened,[["A.md",2],["A.md",2]])
 assert.equal(p.mark(b),3)
 const saved=structuredClone(p.s)
 const second=await fixture(notes,saved)
 assert.equal(second.p.isFavorite(second.qs("A.md")[1]),true)
 p.setQuestion(b,true)
 await p.randomReview(1)
 assert.equal(p.favoriteCount(p.items),0);assert.equal(opened.length,2)
 p.setQuestion(b,false);p.setFavorite(b,false)
 await p.randomReview(1)
 assert.equal(opened.length,2);assert.equal(p.mark(b),3)
 p.setFavorite(c,true)
 await p.randomReview(1);assert.equal(opened.length,2)
 await p.randomReview(2);assert.deepEqual(opened.at(-1),["B.md",0])
 assert.deepEqual(notes,{"A.md":"### A\none\n### B\ntwo\n","B.md":"### C\nthree\n"})
})
test("favoriting is unavailable in ungrouped notes or for ambiguous questions, and renames move only the right note",async()=>{
 const {p,qs}=await fixture({"A.md":"### Same","B.md":"### Same","C.md":"### Same\n### Same"},{groups:{"A.md":1,"B.md":0,"C.md":2}})
 const a=qs("A.md")[0],b=qs("B.md")[0]
 for(const row of [a,b,...qs("C.md")])p.setFavorite(row,true)
 assert.equal(Object.keys(p.s.favorites).length,1)
 assert.equal(p.isFavorite(b),false)
 assert.equal(p.remapRecords(x=>x==="A.md"?"Folder/A.md":x),true)
 assert.equal(JSON.parse(Object.keys(p.s.favorites)[0])[0],"Folder/A.md")
})

test("mobile review opens new questions for reading and returns from Learn even for an existing note",async()=>{
 const {p,leaf,run,workspace}=await fixture({"a.md":"### A\nanswer"},{groups:{"a.md":1}})
 p.app.isMobile=true
 const history=[]
 p.studyArea={returnToNote:()=>history.push("dismiss")}
 leaf.getViewState=()=>({state:{file:leaf.view.file?.path,mode:"source"}})
 leaf.openFile=async(file,opts)=>{leaf.view.file=file;history.push(["open",opts.state.mode])}
 leaf.view.setEphemeralState=opts=>history.push(["jump",opts.line,opts.focus])
 workspace.setActiveLeaf=(_,opts)=>history.push(["active",opts.focus])
 workspace.revealLeaf=async()=>history.push("existing")
 await run()
 await run()
 const steps=["dismiss",["active",false],["jump",0,false]]
 assert.deepEqual(history,[["open","preview"],...steps,"existing",...steps])
})
