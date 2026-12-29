'use strict';
// Plugin lifecycle and composition. Keep state on the one Study instance.
const {productName}=require('./brand')
const {addEditor}=require('./editor-decorations')
const {defaults,setupGroups}=require('./groups')
const {getGuidePref,localText,setupLanguage,studyViewKey}=require('./language')
const {ItemView,Menu,Notice,Platform,Plugin,PluginSettingTab,addIcon,removeIcon,setIcon}=require('obsidian')
const {headers,legacyMatching,matchingRules,splitList}=require('./parser')
const {Options}=require('./settings')
const {joinStudyArea}=require('./study-area')

const QuizPractice=require('./quiz-plugin')
const {prepareQuizDirectory}=require('./quiz-store')
const {createSkinPicker}=require('./skin-picker')

class Study extends Plugin{
 async onload(){
  const stored=await this.loadData()||{}
  if(this.dead)return
  if(Array.isArray(stored)||typeof stored!=="object"||stored.stats&&stored.sessions){
   throw Error("背诵数据格式不正确。请勿用选择题的 data.json 覆盖背诵进度。")
  }
  this.s={documents:{},legacySections:{},sections:{},groups:{},folders:{},marks:{},skip:{},favorites:{},...stored,options:{...defaults,...stored.options}}
  // Expanding an old vault's rules without a preview could clear duplicate
  // progress. Retain its old scope until the user opts in via Reset or Edit.
  if(!this.s.options.matching){
   const tracked=Object.keys(this.s.marks).length||Object.keys(this.s.skip).length
   this.s.options.matching=matchingRules(tracked?legacyMatching:undefined)
  }
  setupLanguage(this)
  if(!stored.decks&&!stored.options?.first)this.s.options.first=this.guideLang==="en"?"Default review group":"默认背诵组"
  setupGroups(this.s)
  this.indexed=false;this.seq=0;this.raw=new Map();this.items=[];this.idx=new Map();this.version=0;this.queue=Promise.resolve()
  this.document=this.app.workspace.containerEl?.ownerDocument||globalThis.document
  const w=this.app.workspace,v=this.app.vault,cache=this.app.metadataCache
  this.skins=createSkinPicker(this)
  this.registerStudyView()
  this.registerGroups()
  this.registerChoices(w)
  this.obs=new MutationObserver(()=>this.schedule())
  for(const ev of ["layout-change","file-open","active-leaf-change"])this.registerEvent(w.on(ev,()=>this.schedule()))
  this.registerEvent(w.on("editor-change",(editor,info)=>{
   if(info?.file?.path)this.delayEdit(info.file.path,editor)
  }))
  this.registerEvent(v.on("rename",(f,old)=>{this.rename(old,f.path);this.refresh()}))
  this.registerEvent(v.on("create",()=>this.refresh()))
  this.registerEvent(v.on("delete",f=>{
   if(this.dead||!this.ready||!f?.path)return
   this.seq++
   if(this.retire(f.path))this.persist()
   this.invalidate();this.refresh()
  }))
  if(cache){
   this.registerEvent(cache.on("resolved",()=>this.refresh()))
   this.registerEvent(cache.on("changed",(f,text,meta)=>{
    if(!this.ready||f.extension!=="md")return
    if(v.getAbstractFileByPath&&v.getAbstractFileByPath(f.path)!==f)return
    const list=headers(text,meta,this.s.options)
    list.pending=!!text.trim()&&!meta?.sections
    this.raw.set(f.path,{stamp:this.stamp(f),list})
    if(this.index(f,this.raw.get(f.path).list))this.persist()
    this.invalidate()
   }))
  }
  if(PluginSettingTab){
   this.registerEvent(w.on("file-menu",(menu,file)=>{
    if(this.dead||this.studyVisible===false||file.extension&&file.extension!=="md")return
    if(file.extension==="md"){
     const c=this.idx.get(file.path)
     if(!c?.qs.length||c.blocked)return
    }
    menu.addItem(item=>this.fileMenu(item,file))
   }))
  }
  addEditor(this)
  w.onLayoutReady(()=>{
   if(this.dead)return
   this.beginManualGroups(stored)
   this.ready=true
   this.loadNotes()
   if(this.s.pendingRules)this.showRuleBanner()
  })
  await this.startQuiz()
 }
 async startQuiz(){
  const old="yiji-practice",plugins=this.app.plugins
  if(plugins?.enabledPlugins?.has?.(old)||plugins?.plugins?.[old]){
   new Notice("请先停用旧版 Quiz Rounds，再重新加载 "+productName+"，选择题进度会自动导入。",10000)
   return
  }
  try{
   const dir=await prepareQuizDirectory(this.app,this.manifest)
   if(this.dead)return
   this.quiz=new QuizPractice(this,dir)
   await this.quiz.onload()
  }catch(error){
   this.quiz?.onunload();this.quiz=null
   if(!this.dead){
    console.error(productName+": failed to open quiz data",error)
    new Notice("选择题记录读取失败。原文件已保留，请检查旧题库文件和存储权限后重新加载。背诵仍可使用。",12000)
   }
  }
 }
 // One native ItemView and one settings tab per vault. Each participant
 // renders its own DOM and persists only its own learning records.
 registerStudyView(){
  const w=this.app.workspace,key=studyViewKey
  let initial=true
  try{
   const saved=this.app.loadLocalStorage?this.app.loadLocalStorage(key):
    JSON.parse(window.localStorage.getItem(this.app.vault.getName()+":"+key))
   if(typeof saved==="boolean")initial=saved
  }catch{/* Storage is optional. */}
  w.trigger?.("study-view:query-v1",visible=>{
   if(typeof visible==="boolean")initial=visible
  })
  this.studyVisible=initial
  this.chosenDeck=getGuidePref(this,"selected-deck")
  this.registerEvent(w.on("study-view:change-v1",visible=>this.setStudyView(visible)))
  this.registerEvent(w.on("study-view:query-v1",reply=>{
   if(!this.dead&&typeof reply==="function")reply(this.studyVisible)
  }))
  this.registerEvent(w.on("study-view:recall-query-v1",reply=>{
   if(!this.dead&&typeof reply==="function")reply(true)
  }))
  w.trigger?.("study-view:recall-v1",true)
  this.studyArea=joinStudyArea(this,{ItemView,PluginSettingTab,Platform,setIcon,addIcon,removeIcon,Menu,Notice},{
   inspect:(path,text,file)=>this.inspectRecall(path,text,file),
   coverage:()=>this.recallCoverage(),imported:()=>this.refresh(),
   importRules:()=>{
    const options=this.s.options
    const {levels,prefixes}=matchingRules(options)
    const level=levels.includes(3)?3:levels[0]
    const omitted=splitList(options.omitFiles)
    return {
     marker:level?"#".repeat(level)+" ":prefixes[0]||"",
     includes:path=>!omitted.some(x=>path.split("/").pop().toLowerCase().includes(x.toLowerCase())),
     grouped:()=>false
    }
   },
   id:"recall",order:2,name:()=>localText(this)("背诵","Review"),language:()=>this.guideLang,
   visible:()=>this.studyVisible,toggle:()=>this.toggleStudyView(),
   mount:(root,route)=>{
    this.dock=root
    this.routeStudy=route
    this.dockKey=null
    this.renderDock()
    if(this.s.pendingRules)this.showRuleBanner()
    return ()=>{
     if(this.dock===root){
      this.ruleBanner?.remove();this.ruleBanner=null
      this.syncBanner?.remove();this.syncBanner=null
      this.dock=this.dockKey=this.routeStudy=null
     }
    }
   },
   preferences:(root,look,tab)=>{
    this.settingsTab=new Options(this,root,tab,false)
    this.lookTab=new Options(this,look,tab,true)
    this.settingsTab.display()
    this.lookTab.display()
    return ()=>{this.settingsTab.hide();this.lookTab.hide()}
   }
  })
 }
 renderStudyToggle(){this.studyArea?.sync()}
 toggleStudyView(){
  if(this.dead)return
  const visible=!this.studyVisible,key=studyViewKey
  this.setStudyView(visible)
  try{
   if(this.app.saveLocalStorage)this.app.saveLocalStorage(key,visible)
   else window.localStorage.setItem(this.app.vault.getName()+":"+key,JSON.stringify(visible))
  }catch{/* Keep toggling available even if the vault is read-only. */}
  this.app.workspace.trigger?.("study-view:change-v1",visible)
 }
 setStudyView(visible){
  if(this.dead||typeof visible!=="boolean"||this.studyVisible===visible)return
  this.studyVisible=visible
  this.renderStudyToggle()
  if(visible)this.paint()
  else{
   this.dialog?.close()
   this.cancelTarget?.()
   this.clearStudyControls()
  }
  // Live Preview is owned by CodeMirror. Update its decorations, never its DOM.
  this.redraw?.()
 }
 onunload(){
  this.dead=true
  this.skins?.dispose()
  this.quiz?.onunload();this.quiz=null
  if(!this.obs)return
  this.dialog?.close()
  this.ruleBanner?.remove()
  this.syncBanner?.remove()
  this.settingsTab?.hide()
  this.lookTab?.hide()
  for(const path of this.noteEdits?.keys()||[])this.stopEdit(path)
  this.cancelTarget?.()
  this.app.workspace.trigger?.("study-view:recall-v1",false)
  this.clearStudyControls()
  this.studyArea?.dispose()
 }
 clearStudyControls(){
  const win=this.document?.defaultView
  if(this.dead)win?.clearTimeout(this.wait)
  win?.cancelAnimationFrame?.(this.frame)
  this.frame=null
  this.targets=new WeakMap()
  this.readingTargets=new WeakMap()
  this.obs.disconnect()
  for(const margin of this.margins?.values()||[])margin.dispose()
  this.margins?.clear()
  for(const doc of this.reviewDocuments()){
   doc.querySelectorAll(".xr-inline,.xr-head,.xr-badge,.xr-section-count,.xr-totals")
    .forEach(e=>{if(!e.closest(".cm-editor")){e.remove()}})
   doc.querySelectorAll(".xr-qline").forEach(x=>x.replaceWith(...x.childNodes))
   doc.querySelectorAll(".xr-study").forEach(e=>e.classList.remove("xr-study"))
   doc.querySelectorAll(".xr-muted,.xr-dim,.xr-question")
    .forEach(e=>{if(!e.closest(".cm-editor"))e.classList.remove("xr-muted","xr-dim","xr-question")})
  }
 }
}

// Preserve the class method descriptors and reject accidental name collisions.
for(const feature of [
  require('./rules'),
  require('./context-actions'),
  require('./index-notes'),
  require('./progress'),
  require('./review-session'),
  require('./banners'),
  require('./group-actions'),
  require('./group-list'),
  require('./inline-controls'),
]){
  for(const [name,value] of Object.entries(feature)){
    if(Object.hasOwn(Study.prototype,name))throw new Error("Duplicate Study method: "+name)
    Object.defineProperty(Study.prototype,name,{value,writable:true,configurable:true})
  }
}
module.exports=Study
