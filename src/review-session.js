'use strict';
const {GroupDialog}=require('./group-dialog')
const {localText}=require('./language')
const {Notice}=require('obsidian')
const {revision}=require('./parser')
const {pickReview}=require('./review')

module.exports={
 activeItem(){
  const c=this.idx.get(this.app.workspace.getActiveFile()?.path||this.lastStudyNote)
  return c?.qs.length&&!c.blocked?c:null
 },
 showGroup(mode,deck,seed){
  if(this.dead||this.studyVisible===false)return
  this.dialog?.close()
  this.dialog=new GroupDialog(this,mode,deck,seed)
  this.dialog.open()
 },
 quickGroup(){this.showGroup("pick",null,this.activeItem())},
 editGroup(deck=null,seed=null){this.showGroup("edit",deck,seed)},
 async randomReview(groupId=null){
  if(this.dead||this.studyVisible===false||this.jumping)return
  const t=localText(this)
  const tell=(zh,en)=>{if(!this.dead&&this.studyVisible!==false&&Notice)new Notice(t(zh,en))}
  const wait=()=>tell("正在整理题目，请稍后再试。","Questions are still being indexed. Try again in a moment.")
  if(!this.indexed)return wait()
  const favoritesOnly=!!this.favoritesOnly
  const {question:q,pending,conflicts,completed}=pickReview(this,groupId,Math.random,favoritesOnly)
  if(!q){
   if(pending)return wait()
   if(conflicts)return tell("剩下的题目有重名，请先修改重复的题干。","Only duplicate questions remain. Give them distinct titles first.")
   if(favoritesOnly)return tell("本组暂无收藏题。","No favorites in this group.")
   if(completed)return tell("已全部背完三遍。","All questions reviewed three times.")
   return tell("无题可抽，请检查分组和免背设置。","No questions to draw. Check your groups and skipped questions.")
  }
  this.jumping=true
  try{
   const {workspace:w,vault}=this.app
   const active=w.getMostRecentLeaf(),origin=active?.view.file
   const file=vault.getAbstractFileByPath(q.path)
   const current=()=>this.valid(q)&&!this.raw.get(q.path)?.list.pending&&
    file?.path===q.path&&vault.getAbstractFileByPath(q.path)===file&&
    (groupId==null||this.idx.get(q.path).members.includes(groupId))&&!this.skipped(q)&&
    (favoritesOnly?this.isFavorite(q):this.mark(q)<3)
   // Don't send a recently edited note to an obsolete line or create a missing file.
   if(!current()||revision(await vault.cachedRead(file))!==q.rev||!current()){
    if(!this.dead)this.refresh()
    return wait()
   }
   // Don't take over a different tab the user switched to during the read.
   if(active!==w.getMostRecentLeaf()||active?.view.file!==origin)return
   // Review belongs in the central document area, even if Learn or a copy
   // of the note is currently focused in a separate window.
   const inMain=l=>l&&(!w.rootSplit||l.getRoot?.()===w.rootSplit)
   const matches=l=>inMain(l)&&(l.view.file===file||(l.isDeferred&&l.getViewState().state?.file===file.path))
   const open=origin===file&&inMain(active)&&active.view.getViewType()==="markdown"?active:w.getLeavesOfType("markdown").find(matches)
   let leaf=open
   if(!leaf){
    const recent=w.getMostRecentLeaf(w.rootSplit)
    const target=inMain(recent)?recent:w.getLeavesOfType("markdown").find(inMain)
    if(target&&["empty","markdown"].includes(target.view?.getViewType?.())&&!target.getViewState?.()?.pinned)leaf=target
    else if(target?.parent&&w.createLeafInTabGroup)leaf=w.createLeafInTabGroup(target.parent)
    else leaf=w.getLeaf("tab")
    if(!inMain(leaf))throw Error("No main document pane")
   }
   if(open){
    // A restored background tab can have its file path but no Markdown view yet.
    if(leaf.isDeferred){
     await leaf.loadIfDeferred()
     if(!current()||active!==w.getMostRecentLeaf()||active?.view.file!==origin)return
    }
    await w.revealLeaf(leaf)
   }else{
    // Newly opened review notes can be read without summoning the soft keyboard.
    const {mode,source}=this.app.isMobile?{mode:"preview"}:(inMain(active)?active:leaf)?.getViewState?.()?.state||{}
    await leaf.openFile(file,{active:true,...(mode==="preview"||mode==="source"?{state:{mode,source}}:{})})
   }
   const view=leaf.view
   if(!current()||view.file!==file||revision(view.getViewData())!==q.rev)return wait()
   w.containerEl?.ownerDocument?.defaultView?.focus?.()
   this.studyArea?.returnToNote?.()
   const focus=!this.app.isMobile
   w.setActiveLeaf(leaf,{focus})
   view.setEphemeralState({line:q.line,focus})
   if(view.getMode()==="source"){
    const at={line:q.line,ch:0}
    view.editor.setCursor(at)
    view.editor.scrollIntoView({from:at,to:at},true)
   }
   this.lastReviewKey=q.key
   this.showReviewTarget(leaf,q)
   return q
  }catch{
   tell("没能打开这道题，请检查笔记是否仍在库中。","Couldn’t open this question. Check that the note is still available.")
  }finally{this.jumping=false}
 },
 showReviewTarget(leaf,q){
  this.cancelTarget?.()
  const root=leaf.view.contentEl
  if(!root||leaf.view.getMode()==="source"&&leaf.getViewState().state?.source)return
  // Reading view lazily renders sections. Use the indexed line, not the first
  // heading with matching text. A paragraph can contain several Q: prompts.
  const win=root.ownerDocument.defaultView
  let timer,frame,target
  const cancel=()=>{
   win.clearTimeout(timer)
   win.cancelAnimationFrame(frame)
   target?.classList.remove("xr-jump-target")
   this.cancelTarget=null
  }
  this.cancelTarget=cancel
  timer=win.setTimeout(cancel,1800)
  const find=()=>{
   if(this.dead||this.idx.get(q.path)?.rev!==q.rev||leaf.view.file?.path!==q.path||
      this.app.workspace.getMostRecentLeaf()!==leaf)return cancel()
   const reading=leaf.view.getMode()==="preview"
   const selector=reading?".markdown-preview-view .xr-question":".markdown-source-view .cm-active.xr-question"
   target=Array.from(root.querySelectorAll(selector)).find(node=>{
    if(!node.getClientRects().length)return false
    if(!reading)return leaf.view.editor.getCursor().line===q.line
    const row=this.targets.get(node)?.row
    return row?.key===q.key&&row.line===q.line&&row.rev===q.rev
   })
   if(!target){frame=win.requestAnimationFrame(find);return}
   if(reading)target.scrollIntoView({block:this.app.isMobile?"start":"center",inline:"nearest",behavior:"instant"})
   target.classList.add("xr-jump-target")
  }
  frame=win.requestAnimationFrame(find)
 },
 // Keep confirmations visible when a note check or import draft hides the group panel.
}
