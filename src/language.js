'use strict';
const {Platform,getLanguage}=require('obsidian')

const localText=plugin=>(zh,en)=>plugin.guideLang==="en"?en:zh
function indexPendingMessage(plugin){
 return localText(plugin)("还有笔记未完成索引。修改已保留，请稍后重试。","Some notes are still being indexed. Your changes are intact. Please try again shortly.")
}
// Keep command IDs stable so existing Obsidian hotkeys continue to work.
const guideCommands=[
 {id:"quick-group",name:"当前章背诵分组",en:"Choose a group",keys:[{modifiers:["Alt"],key:"g"}],run:p=>p.quickGroup()},
 {id:"new-group",name:"新建背诵组",en:"Create a group",run:p=>p.editGroup(null,p.activeItem())},
 {id:"manage-groups",name:"管理背诵组",en:"Manage groups",run:p=>p.showGroup("pick",null,null)},
 {id:"review-settings",name:"背诵设置",en:"Review settings",run:p=>p.openPreferences()},
 {id:"random-review",name:"随机跳题",en:"Jump to a random question",run:p=>p.randomReview()}
]
const studyViewKey="study-view:visible:v1"
const guideKey=(plugin,name)=>(plugin.manifest?.id||"xigai-mirror")+":guide:"+name
function getGuidePref(plugin,name){
 const key=guideKey(plugin,name)
 try{
  if(plugin.app.loadLocalStorage)return plugin.app.loadLocalStorage(key)
  // Obsidian before 1.8.7 has no vault-scoped local storage API.
  return JSON.parse(window.localStorage.getItem(plugin.app.vault.getName()+":"+key))
 }catch{return null}
}
function setGuidePref(plugin,name,value){
 const key=guideKey(plugin,name)
 try{
  if(plugin.app.saveLocalStorage)plugin.app.saveLocalStorage(key,value)
  else window.localStorage.setItem(plugin.app.vault.getName()+":"+key,JSON.stringify(value))
 }catch{/* In-memory preferences still work. */}
}
// Prefer the app's UI language. A locale is a better signal than a time zone.
function resolveGuideLanguage(mode){
 if(mode==="zh"||mode==="en")return mode
 const host=typeof window==="undefined"?null:window.activeWindow||window
 for(const read of [()=>getLanguage?.(),()=>host?.document.documentElement.lang,
                     ()=>host?.navigator.languages?.[0],()=>host?.navigator.language]){
  try{
   const tag=read()?.trim().toLowerCase().replace(/_/g,"-")
   if(!tag||tag==="und"||!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/.test(tag))continue
   return tag.split("-")[0]==="zh"?"zh":"en"
  }catch{/* A host with no language API can still supply the document locale. */}
 }
 return "en"
}
function setupLanguage(plugin){
 const stored=getGuidePref(plugin,"language")
 plugin.guideMode=["zh","en"].includes(stored)?stored:"auto"
 plugin.guideLang=resolveGuideLanguage(plugin.guideMode)
 if(typeof window!=="undefined"&&plugin.registerDomEvent)plugin.registerDomEvent(window,"languagechange",()=>{
  if(plugin.guideMode==="auto")setGuideMode(plugin,"auto",false)
 })
}
function setGuideMode(plugin,mode,persist=true){
 plugin.guideMode=mode
 if(persist)setGuidePref(plugin,"language",mode)
 const next=resolveGuideLanguage(mode)
 if(plugin.guideLang===next)return
 plugin.guideLang=next
 plugin.renderStudyToggle()
 plugin.paint()
 plugin.redraw?.()
 plugin.settingsTab?.refreshLanguage()
 plugin.lookTab?.refreshLanguage()
 if(plugin.s?.pendingRules)plugin.showRuleBanner()
}
function asKeycap(combo,mac){
 if(!Array.isArray(combo?.modifiers)||!combo.key)return ""
 const aliases={Mod:mac?"Cmd":"Ctrl",Meta:mac?"Cmd":"Win",Alt:mac?"Option":"Alt",Control:"Ctrl"}
 const key=combo.key===" "?"Space":combo.key.length===1?combo.key.toUpperCase():combo.key
 return [...combo.modifiers.map(m=>aliases[m]||m),key].join(" + ")
}
async function guideBindings(plugin){
 const {vault}=plugin.app,mac=!!Platform?.isMacOS
 const prefix=(plugin.manifest?.id||"xigai-mirror")+":"
 let saved={},known=true
 // Only the plugin's own bindings are displayed. Never edit hotkeys.json.
 if(vault?.adapter&&vault.configDir){
  try{
   const path=vault.configDir+"/hotkeys.json"
   if(await vault.adapter.exists(path))saved=JSON.parse(await vault.adapter.read(path))||{}
  }catch{known=false}
 }
 const keys={}
 for(const cmd of guideCommands){
  const value=saved[prefix+cmd.id]
  const combos=Array.isArray(value)?value:cmd.keys||[]
  keys[cmd.id]=combos.map(c=>asKeycap(c,mac)).filter(Boolean)
 }
 return {keys,known}
}
// Opening the native pane is optional. Keep the written steps for other app versions.

module.exports={getGuidePref,guideBindings,guideCommands,indexPendingMessage,localText,setGuideMode,setGuidePref,setupLanguage,studyViewKey};
