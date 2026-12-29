'use strict';
const {el}=require('./elements')
const {localText}=require('./language')
const {Component,Menu}=require('obsidian')
const {revision}=require('./parser')
const {addReadingActions}=require('./reading')

module.exports={
 documentChoices(c){
  const t=localText(this)
  const mode=this.s.documents[c.path],out=[]
  if(mode!==false)out.push([t("本文全部纳入背诵","Include this entire note"),"list-checks",()=>this.setDocument(c,false)])
  if(mode!==true)out.push([t("本文全部免背","Skip this entire note"),"list-minus",()=>this.setDocument(c,true)])
  if(mode!=null)out.push([t("按小节和条目管理","Use section and question settings"),"list-tree",()=>this.setDocument(c,null)])
  return out
 },
 choices(c,row){
  const t=localText(this)
  if(!c||!row)return []
  const out=[]
  const section=row.level===2&&row.sectionKey
  if(!row.key&&!section)return out
  if(!c.def||c.blocked)return out
  if(row.key&&!row.conflict&&!this.skipped(row)){
   const star=this.isFavorite(row)
   out.push([star?t("取消收藏","Remove from favorites"):t("收藏此题","Add to favorites"),star?"star-off":"star",()=>this.setFavorite(row,!star)])
  }
  if(this.s.documents[c.path]!=null)return [...out,...this.documentChoices(c)]
  if(section&&!row.ambiguousSection){
   const mode=this.s.sections[section]
   if(mode!==false||this.s.legacySections[section])
    out.push([t("本节全部纳入背诵","Include this entire section"),"list-checks",()=>this.setSection(c,row,false)])
   if(mode!==true||this.s.legacySections[section])
    out.push([t("本节全部免背","Skip this entire section"),"list-minus",()=>this.setSection(c,row,true)])
   if(mode!=null)out.push([t("按条目管理","Use question settings"),"list-tree",()=>this.setSection(c,row,null)])
  }
  if(row.key&&!row.conflict){
   if(this.overall(row)==null){
    const off=this.skipped(row)
    out.push([off?t("纳入此题","Include this question"):t("免背此题","Skip this question"),off?"circle-plus":"circle-minus",()=>this.setQuestion(row,!off)])
   }else if(!section){
    const parent=c.entries.find(r=>r.line===row.sectionLine)
    if(parent)out.push([t("本节按条目管理","Use question settings for this section"),"list-tree",()=>this.setSection(c,parent,null)])
   }
  }
  return out
 },
 addChoices(menu,items){
  for(const [label,icon,action] of items)
   menu.addItem(it=>it.setTitle(label).setIcon(icon).onClick(action))
 },
 reviewDocuments(){
  const docs=new Set(this.document?[this.document]:[])
  this.app.workspace.iterateAllLeaves?.(leaf=>{
   const doc=leaf.view?.containerEl?.ownerDocument
   if(doc)docs.add(doc)
  })
  return docs
 },
 registerChoices(w){
  this.targets=new WeakMap()
  this.sourceLines=new WeakMap()
  this.readingTargets=new WeakMap()
  this.margins=new Map()
  this.registerMarkdownPostProcessor?.((el,ctx)=>{
   const section=ctx.getSectionInfo(el)
   if(!section)return
   let rev
   if(typeof section.text==="string"){
    const indexed=this.idx.get(ctx.sourcePath)?.rev
    const normalized=revision(section.text)
    rev=indexed===normalized?indexed:normalized
   }
   this.sourceLines.set(el,{line:section.lineStart,rev,path:ctx.sourcePath})
   for(const h of el.querySelectorAll("h1,h2,h3,h4,h5,h6,p")){
    this.sourceLines.set(h,{line:section.lineStart,rev,path:ctx.sourcePath,
     locate:()=>ctx.getSectionInfo(el)})
   }
  })
  this.registerEvent(w.on("editor-menu",(menu,editor,info)=>{
   if(this.dead||this.studyVisible===false||editor.getSelection())return
   const c=this.idx.get(info?.file?.path||w.getActiveFile()?.path)
   if(!c||(editor.getValue&&revision(editor.getValue())!==c.rev))return
   const line=editor.getCursor().line
   this.addChoices(menu,this.choices(c,c.entries.find(r=>r.line===line)))
  }))
  if(!Menu)return
  const onContext=e=>{
   if(this.dead||this.studyVisible===false)return
   const t=e.target
   if(!t?.closest||t.closest("a,button,code,input,textarea")||t.ownerDocument.getSelection()?.toString())return
   if(t.closest(".xr-margin-note,.xr-write,.internal-embed,.markdown-embed"))return
   const h=t.closest("h1,h2,h3,h4,h5,h6,.xr-qline")
   const rec=this.targets.get(h),part=t.closest(".xr-gap-hit,.xr-answer-area")
   const attached=this.readingTargets.get(part)||this.readingTargets.get(h)
   const q=attached?.q||rec?.row
   const options=rec?this.choices(rec.c,rec.row):[]
   const editable=q?.key&&!q.conflict&&this.valid(q)
   if(!options.length&&!editable)return
   e.preventDefault();e.stopPropagation()
   const menu=new Menu()
   if(editable)addReadingActions(menu,this,q)
   if(editable&&options.length)menu.addSeparator?.()
   this.addChoices(menu,options)
   menu.showAtMouseEvent(e)
  }
  const main=this.document
  this.registerDomEvent(main,"contextmenu",onContext,true)
  // Popouts have a separate document. Release each listener with its window.
  const windows=new WeakMap()
  const attach=win=>{
   if(!win||win===main.defaultView||windows.has(win))return
   const scope=this.addChild(new Component())
   scope.registerDomEvent(win.document,"contextmenu",onContext,true)
   windows.set(win,scope)
  }
  this.registerEvent(w.on("window-open",(_,win)=>attach(win)))
  this.registerEvent(w.on("window-close",(_,win)=>{
   const scope=windows.get(win)
   if(scope){this.removeChild(scope);windows.delete(win)}
  }))
  // Restored popouts can appear while the workspace layout is loading.
  w.onLayoutReady(()=>{
   if(!this.dead)for(const doc of this.reviewDocuments())attach(doc.defaultView)
  })
 },
}
