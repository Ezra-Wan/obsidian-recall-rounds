'use strict';
// Attach marks and notes to a reading view. Never edit the source here.
const {wrapPrompts}=require('./editor-decorations')
const {bindTouchActions,btn,el}=require('./elements')
const {colors}=require('./groups')
const {localText}=require('./language')
const {styleChecks}=require('./marks')
const {Menu,setIcon}=require('obsidian')
const {matchingRules,revision,tidy}=require('./parser')
const {ReadingMargin,addReadingActions,openWriteDialog}=require('./reading')
const {recallControls}=require('./recall-presenter')
const {renderSkin,unmountSkin}=require('./skin-renderer')

module.exports={
 goToPeer(q,box,editor){
  if(!q.conflict||!this.valid(q))return
  const line=q.peer
  if(editor){
   if(revision(editor.state.doc.toString())!==q.rev)return
   editor.dispatch({selection:{anchor:editor.state.doc.line(line+1).from},scrollIntoView:true})
   editor.focus();return
  }
  const leaf=this.app.workspace.getLeavesOfType("markdown").find(l=>
    l.view.file?.path===q.path&&l.view.contentEl.contains(box))
  if(!leaf)return
  if(leaf.view.setEphemeralState)leaf.view.setEphemeralState({line,focus:false})
  else leaf.setEphemeralState?.({line,focus:false})
 },
 controls(p,q,editor){
  const t=localText(this)
  if(q.conflict){
   const warning=btn(p,"⚠",t("题目重复，请检查","Duplicate question. Click to find the other copy."),()=>this.goToPeer(q,p,editor))
   warning.className="xr-conflict"
   if(setIcon&&warning.nodeType)setIcon(warning,"triangle-alert")
   return
  }
  const overall=this.overall(q)
  if(overall===true)return
  const wrap=el(p,"xr-ctrl",null,"span")
  const {state,dispatch}=recallControls(this,q,()=>{
   const target=this.readingTargets?.get(wrap.closest?.(".xr-question"))
   if(target)target.toggle()
   else openWriteDialog(this,"remark",q)
  })
  const {level:k,skipped:off,star:favorite}=state
  styleChecks(wrap,this.s.options.appearance)
  if(renderSkin(wrap,this.roundsSkins?.current(),"recall",state,dispatch))return
  if(this.app?.isMobile)bindTouchActions(wrap)
  if(!off)colors.forEach((color,j)=>{
   const b=btn(wrap,k>j?"✓":"",k===j+1?t("撤销第 "+k+" 次","Undo review "+k):t("记为 "+(j+1)+" 次","Mark review "+(j+1)),()=>dispatch("mark"+(j+1)))
   b.setAttribute("data-action","mark"+(j+1))
   b.style.setProperty("--xr-color","var(--rr-mark"+(j+1)+", "+color+")");b.setAttribute("aria-pressed",String(k>j))
  })
  if(!off){
   const star=btn(wrap,setIcon?"":favorite?"★":"☆",favorite?t("取消收藏","Remove from favorites"):t("收藏此题","Add to favorites"),
    ()=>dispatch("star"))
   star.setAttribute("data-action","star")
   star.className="xr-favorite"
   star.setAttribute("aria-pressed",String(favorite))
   if(setIcon)setIcon(star,"star")
   const note=btn(wrap,setIcon?"":"✎",t("备注","Note"),()=>dispatch("note"))
   note.setAttribute("data-action","note")
   note.className="xr-note-link"
   note.classList.toggle("has-content",q.hasRemark)
   note.setAttribute("aria-expanded","false")
   if(setIcon)setIcon(note,"message-square-text")
   if(this.app?.isMobile&&Menu){
    // Touch devices have no reliable hover affordance on an answer.
    const more=btn(wrap,"",t("题目操作","Question actions"),()=>{
     if(!this.valid(q))return
     const menu=new Menu()
     addReadingActions(menu,this,q)
     if(this.overall(q)==null)menu.addItem(item=>item.setTitle(t("免背此题","Skip this question")).setIcon("minus-circle").onClick(()=>{
      if(this.valid(q)&&!this.skipped(q))this.setQuestion(q,true)
     }))
     const box=more.getBoundingClientRect()
     menu.showAtPosition({x:box.left+box.width/2,y:box.bottom},more.ownerDocument)
    })
    more.className="xr-question-menu"
    if(setIcon)setIcon(more,"ellipsis");else more.textContent="…"
    return
   }
  }
  if(overall==null)btn(wrap,off?t("恢复","Restore"):"−",off?t("恢复此题","Include this question"):t("免背此题","Skip this question"),()=>dispatch("skip")).classList.add("xr-skip")
 },
 paint(){
  if(this.dead||this.studyVisible===false)return
  this.obs.disconnect()
  const w=this.app.workspace
  const watch=new Set(),readingRoots=new Set()
  const sync=(p,cls,key,fn,before)=>{
   let node=p.querySelector(":scope > ."+cls)
   if(node?.xrKey===key)return
   unmountSkin(node?.querySelector?.(".xr-ctrl"))
   node?.remove()
   if(key===null)return
   node=el(p,cls,null,cls==="xr-inline"||cls==="xr-section-count"?"span":"div");node.xrKey=key;if(before)p.insertBefore(node,before);fn(node)
  }
  const signature=this.version+"|"+this.guideLang+"|"+this.skinRevision+"|"
  this.renderDock()
  const {prefixes}=matchingRules(this.s.options)
  const prefixKey=JSON.stringify(prefixes)
  for(const leaf of w.getLeavesOfType("markdown")){
   const view=leaf.view,root=view.contentEl;if(!root)continue
   const c=this.idx.get(view.file?.path),g=c?.def,reading=view.getMode()==="preview"
   // A candidate in the group picker remains an ordinary Markdown note.
   // Do not wrap prefixes, attach a context menu or watch its reading DOM.
   if(!g||!c.qs.length){
    if(root.xrPrefixKey!=null||root.classList.contains?.("xr-study")){
     root.classList.remove("xr-study")
     delete root.xrPrefixKey
     for(const h of root.querySelectorAll(".markdown-preview-view :is(h1,h2,h3,h4,h5,h6,.xr-qline)")){
      this.targets.delete(h);this.readingTargets.delete(h)
      unmountSkin(h.querySelector(":scope > .xr-inline .xr-ctrl"))
      h.querySelector(":scope > .xr-inline")?.remove()
      h.classList.remove("xr-question","xr-dim")
      if(h.classList.contains("xr-qline"))h.replaceWith(...h.childNodes)
     }
    }
    continue
   }
   root.classList.add("xr-study")
   watch.add(root)
   if(!reading)continue
   if(root.xrPrefixKey!==prefixKey){
    for(const node of root.querySelectorAll(".markdown-preview-view .xr-qline")){
     unmountSkin(node.querySelector(":scope > .xr-inline .xr-ctrl"))
     node.querySelector(":scope > .xr-inline")?.remove()
     this.targets.delete(node)
     node.replaceWith(...node.childNodes)
    }
    root.xrPrefixKey=prefixKey
   }
   if(c?.qs.some(q=>!q.level))wrapPrompts(root,this.sourceLines,prefixes,c)
   const seen=new Map(),groups=new Map(),rendered=[]
   for(const h of root.querySelectorAll(".markdown-preview-view :is(h1,h2,h3,h4,h5,h6,.xr-qline)")){
    if(h.closest(".internal-embed,.markdown-embed,blockquote,.callout"))continue
    let text=h.dataset.heading
    if(!text){
     const copy=h.cloneNode(true)
     copy.querySelectorAll(".xr-inline,.xr-section-count,.heading-collapse-indicator,.heading-copy-link,.xr-margin-note,.xr-write-hover,.xr-gap-hit").forEach(n=>n.remove())
     text=copy.textContent
    }
    const title=tidy(text),level=h.tagName==="SPAN"?0:Number(h.tagName[1]),match=level+" "+title
    rendered.push({h,match,level,title})
    groups.set(match,(groups.get(match)||0)+1)
   }
   for(const {h,match,level,title} of rendered){
    const pos=seen.get(match)||0
    seen.set(match,pos+1)
    let source=this.sourceLines.get(h)
    if(source&&c&&(source.rev!==c.rev||source.path!==c.path)){
     let live
     try{live=source.locate?.()}catch{live=null}
     if(live?.text!=null&&revision(live.text)===c.rev&&
        (source.path===c.path||view.previewMode?.renderer?.getSectionInfo?.(h))){
      source={...source,path:c.path,line:live.lineStart+(source.offset||0),rev:c.rev}
      this.sourceLines.set(h,source)
     }
    }
    const matches=c?.entries.filter(r=>r.title===title&&r.level===level)||[]
    const row=source?((!source.path||source.path===c?.path)&&(!source.rev||source.rev===c?.rev)
      ?matches.find(r=>r.line===source.line):null)
      :(!c?.quizLabels?.has(match)&&matches.length===groups.get(match)?matches[pos]:null)
    if(row)this.targets.set(h,{c,row})
    else this.targets.delete(h)
    const q=row?.key?row:null
    h.classList.toggle("xr-question",!!(g&&q))
    h.classList.toggle("xr-dim",!!(g&&q&&(this.mark(q)||this.skipped(q))))
    sync(h,"xr-inline",g&&q?JSON.stringify([q.key,q.line,signature,this.mark(q),this.isFavorite(q),this.skipped(q),this.overall(q)]):null,p=>this.controls(p,q))
   }
   if(g&&c.qs.length&&this.margins&&root.querySelector?.(".markdown-preview-view")){
    readingRoots.add(root)
    if(!this.margins.has(root))this.margins.set(root,new ReadingMargin(this,root))
    this.margins.get(root).refresh(c,rendered)
   }
  }
  for(const [root,margin] of this.margins||[])if(!readingRoots.has(root)){
   margin.dispose();this.margins.delete(root)
  }
  for(const r of watch)this.obs.observe(r,{childList:true,subtree:true})
 },
}
