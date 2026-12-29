'use strict';
const {insertQuestion,makeEditSnapshot,newQuestionSnapshot,saveQuestionEdit}=require('./edit')
const {el,getField,keyboardButton}=require('./elements')
const {indexPendingMessage,localText}=require('./language')
const {Modal,Notice,setIcon}=require('obsidian')

function editingLabel(p,kind){
 const t=localText(p)
 return kind==="insert"?t("插入题目","Insert question"):kind==="new"?t("新建题目","New question"):
  kind==="answer"?t("修改答案","Edit answer"):t("备注","Note")
}
function writeForm(p,host,kind,shot,close){
 const t=localText(p),creating=kind==="new"||kind==="insert",memo=kind==="remark"
 host.classList.add("xr-write")
 host.addEventListener("click",e=>e.stopPropagation())
 host.addEventListener("mousedown",e=>e.stopPropagation())
 host.addEventListener("contextmenu",e=>e.stopPropagation())
 if(memo){
  const head=el(host,"xr-write-head")
  el(head,"",t("备注","Note"),"span")
  const hide=keyboardButton(head,"xr-write-close","×",()=>{if(!busy)close(false)})
  hide.setAttribute("aria-label",t("收起备注","Collapse note"))
 }
 const prompt=creating?getField(host,t("题目","Question"),t("题目","Question")):null
 const area=el(host,"xr-write-text",null,"textarea")
 area.placeholder=memo?t("写备注","Add a note"):t("答案","Answer")
 area.setAttribute("aria-label",editingLabel(p,kind))
 const initial=creating?"":shot.values[kind]
 area.value=initial;area.rows=memo?2:5
 const error=el(host,"xr-write-error");error.hidden=true;error.setAttribute("role","alert")
 const buttons=el(host,"xr-write-buttons")
 const cancel=keyboardButton(buttons,"xr-write-cancel",t("取消","Cancel"),()=>{if(!busy)close(false)})
 const save=keyboardButton(buttons,"mod-cta xr-write-save",t("保存","Save"),()=>commit())
 let busy=false
 function fit(){
  if(!area.isConnected)return
  area.style.height="auto"
  area.style.height=(memo?Math.max(54,area.scrollHeight+2):Math.min(Math.max(112,area.scrollHeight+2),Math.max(140,host.ownerDocument.defaultView.innerHeight*0.52)))+"px"
 }
 function update(){
  const dirty=creating?!!prompt.value.trim():area.value!==initial
  save.disabled=busy||!dirty
  cancel.disabled=busy
  buttons.hidden=memo&&!dirty
  error.hidden=true
  fit()
 }
 async function commit(){
  if(busy||save.disabled)return
  busy=true;save.disabled=cancel.disabled=area.disabled=true
  if(prompt)prompt.disabled=true
  try{
   if(creating)await insertQuestion(p,shot,prompt.value,area.value)
   else await saveQuestionEdit(p,shot,{[kind]:area.value})
   close(true)
  }catch(err){
   busy=false;area.disabled=false
   if(prompt)prompt.disabled=false
   update()
   error.textContent=err?.message==="STALE_NOTE"?t("原文已变化，未覆盖。请先复制修改的内容，再重新打开。","The note changed. Copy your draft before reopening."):
    err?.message==="NO_RULES"?t("请先在背诵设置中选一种题目格式。","Enable a question format in review settings first."):
    err?.message==="INVALID_INSERT"||err?.message==="CHANGED_QUESTIONS"?t("题目重复或内容会改变其他题，请核对后再保存。","Check for duplicate titles or changes to other questions."):
    t("保存失败，修改内容仍在这里。","Could not save. Your draft is still here.")
   error.hidden=false
  }
 }
 area.oninput=update
 if(prompt)prompt.oninput=update
 host.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return
  if(e.key==="Escape"&&!busy){e.preventDefault();e.stopPropagation();close(false)}
  else if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.stopPropagation();commit()}
  else if(e.key==="Enter"&&e.target===prompt){e.preventDefault();area.focus()}
 }
 update()
 const focus=()=>{fit();(prompt||area).focus({preventScroll:true})}
 host.ownerDocument.defaultView.requestAnimationFrame(focus)
 return {area,fit,focus,dirty:()=>area.value!==initial||!!prompt?.value.trim()}
}
class WriteDialog extends (Modal||class{}){
 constructor(p,kind,snapshot){super(p.app);this.p=p;this.kind=kind;this.snapshot=snapshot}
 onOpen(){
  this.modalEl.classList.add("xr-modal")
  this.setTitle(editingLabel(this.p,this.kind))
  writeForm(this.p,this.contentEl,this.kind,this.snapshot,()=>this.close())
 }
 onClose(){
  if(this.p.dialog===this)this.p.dialog=null
  this.contentEl.replaceChildren()
 }
}
function openWriteDialog(p,kind,q=null,path=q?.path||p.app.workspace.getActiveFile?.()?.path){
 if(p.dead||p.studyVisible===false||!path)return
 const snapshot=q?makeEditSnapshot(p,q):newQuestionSnapshot(p,path)
 if(!snapshot){if(Notice)new Notice(indexPendingMessage(p));return}
 p.dialog?.close()
 p.dialog=new WriteDialog(p,kind,snapshot)
 p.dialog.open()
}
function addReadingActions(menu,p,q){
 if(!q?.key||q.conflict||!p.valid(q))return
 menu.addItem(i=>i.setTitle(editingLabel(p,"answer")).setIcon("pencil").onClick(()=>openWriteDialog(p,"answer",q)))
 menu.addItem(i=>i.setTitle(editingLabel(p,"insert")).setIcon("list-plus").onClick(()=>openWriteDialog(p,"insert",q)))
}

// Work with the rendered siblings in place. Obsidian owns and recycles them.
function readingBlock(h,sizer){
 let current=h
 while(current.parentElement&&current.parentElement!==sizer&&current.parentElement!==h.closest(".markdown-preview-view")){
  if(current.parentElement.matches(".markdown-preview-section,.markdown-preview-sizer"))break
  current=current.parentElement
 }
 return current
}
function resetReading(root){
 for(const el of root.querySelectorAll(".xr-write-hover,.xr-create-here,.xr-gap-hit"))el.remove()
 for(const el of root.querySelectorAll(".xr-answer-area,.xr-note-host,.xr-note-column,.xr-stretch,.xr-source-note,.xr-answer-parent")){
  el.classList.remove("xr-answer-area","xr-note-host","xr-note-column","xr-stretch","xr-source-note","xr-answer-parent")
  for(const key of ["--xr-reserve","--xr-margin-width"])el.style.removeProperty(key)
 }
}
class ReadingMargin{
 constructor(plugin,root){
  this.p=plugin;this.root=root
  this.panels=new Map()
  const win=root.ownerDocument.defaultView
  this.win=win
  if(win.ResizeObserver){
   this.size=new win.ResizeObserver(()=>this.schedule())
   this.size.observe(root)
  }
  this.resized=()=>this.schedule()
  win.addEventListener?.("resize",this.resized)
 }
 schedule(){
  if(this.frame||!this.panels.size||this.p.dead)return
  this.frame=this.win.requestAnimationFrame(()=>{
   this.frame=null
   if(this.root.isConnected&&!this.p.dead)this.layout()
  })
 }
 dispose(){
  resetReading(this.root)
  this.size?.disconnect()
  this.win.removeEventListener?.("resize",this.resized)
  if(this.frame)this.win.cancelAnimationFrame(this.frame)
  for(const item of this.panels.values())item.panel.remove()
  this.panels.clear()
 }
 key(q){return q.key+(this.duplicates.has(q.key)?"\n"+q.line:"")}
 setOpen(row,on){
  const button=row.h.querySelector(".xr-note-link")
  button?.setAttribute("aria-expanded",String(on))
 }
 close(key){
  const item=this.panels.get(key)
  if(!item)return
  this.panels.delete(key)
  this.setOpen(item.row,false)
  this.size?.unobserve(item.panel)
  item.panel.remove()
  this.layout()
 }
 toggle(row){
  const q=row.q,key=this.key(q),p=this.p
  if(this.panels.has(key)){this.close(key);return}
  const shot=makeEditSnapshot(p,q)
  if(!shot){if(Notice)new Notice(indexPendingMessage(p));return}
  const panel=el(row.block,"xr-margin-note",null,"aside")
  panel.setAttribute("aria-label",q.title+" · "+editingLabel(p,"remark"))
  const item={panel,row,shot}
  this.panels.set(key,item)
  item.form=writeForm(p,panel,"remark",shot,()=>this.close(key))
  this.size?.observe(panel)
  this.setOpen(row,true)
  this.layout()
 }
 layout(){
  const host=this.root
  for(const item of host.querySelectorAll(".xr-note-host,.xr-note-column,.xr-stretch")){
   item.classList.remove("xr-note-host","xr-note-column","xr-stretch")
   item.style.removeProperty("--xr-reserve");item.style.removeProperty("--xr-margin-width")
  }
  for(const {row,panel,form} of this.panels.values()){
   if(!panel.isConnected||!row.block.isConnected)continue
   const first=row.block,width=first.getBoundingClientRect().width
   const narrow=width<460
   first.classList.add("xr-note-host")
   panel.classList.toggle("xr-note-below",narrow)
   if(!narrow){
    const room=Math.min(316,Math.max(166,Math.floor(width*.36)))+"px"
    for(const node of [first,...row.body]){
     if(!node.isConnected)continue
     node.classList.add("xr-note-column");node.style.setProperty("--xr-margin-width",room)
    }
   }
   form.fit()
   if(narrow)continue
   const last=row.body.filter(el=>el.isConnected&&el.getClientRects().length).at(-1)||first
   const gap=Math.ceil(panel.getBoundingClientRect().bottom-last.getBoundingClientRect().bottom)
   if(gap>0){
    const pad=parseFloat(this.win.getComputedStyle(last).paddingBottom)||0
    last.classList.add("xr-stretch")
    last.style.setProperty("--xr-reserve",Math.ceil(gap+pad+12)+"px")
   }
  }
 }
 refresh(c,rendered){
  const p=this.p,root=this.root,sizer=root.querySelector(".markdown-preview-sizer")||root.querySelector(".markdown-preview-view")
  if(!sizer)return
  resetReading(root)
  const rows=[],active=new Set(),duplicate=new Set(),seen=new Set()
  for(const q of c.qs){
   if(seen.has(q.key))duplicate.add(q.key)
   seen.add(q.key)
  }
  this.duplicates=duplicate
  for(const {h} of rendered){
   const q=p.targets.get(h)?.row
   if(!q?.key||q.conflict)continue
   const block=readingBlock(h,sizer)
   const row={q,h,block,body:[],toggle:()=>this.toggle(row)}
   rows.push(row)
   p.readingTargets.set(h,row)
  }
  const boundaries=new Set(rendered.map(({h})=>readingBlock(h,sizer)))
  for(const row of rows){
   const {q,h,block,body}=row
   const key=this.key(q)
   const stop=c.entries.find(r=>r.line>q.line&&(r.base||r.level&&r.level<=(q.level||3)))?.line??Infinity
   let cursor=block.nextElementSibling
   while(cursor){
    if(cursor.matches(".xr-create-here,.mod-footer,.markdown-preview-pusher,.metadata-container,hr,.el-hr"))break
    const next=cursor.querySelector("h1,h2,h3,h4,h5,h6,.xr-qline")
    const nextRow=p.targets.get(next)?.row
    if(boundaries.has(cursor)&&(!nextRow||nextRow.line>=stop))break
    const line=p.sourceLines.get(cursor)?.line
    if(line!=null&&line>=stop)break
    if(cursor.matches("h1,h2,h3,h4,h5,h6,.xr-qline")&&(!p.targets.get(cursor)?.row||p.targets.get(cursor).row.line>=stop))break
    const callout=cursor.matches('.callout[data-callout="note"]')?cursor:cursor.querySelector('.callout[data-callout="note"]')
    const caption=callout?.querySelector(".callout-title-inner")?.textContent.trim()
    if(q.hasRemark&&!body.length&&/^(背诵备注|Recall notes?)$/i.test(caption||"")){
     cursor.classList.add("xr-source-note")
    }else if(!cursor.matches(".is-collapsed,.mod-header")){
     body.push(cursor)
    }
    cursor=cursor.nextElementSibling
   }
   for(const part of body){
    part.classList.add("xr-answer-area")
    p.readingTargets.set(part,row)
   }
   const editAt=body.find(n=>n.getClientRects().length)||block
   editAt.classList.add("xr-answer-parent")
   const button=keyboardButton(editAt,"xr-write-hover","",()=>openWriteDialog(p,"answer",q))
   button.title=editingLabel(p,"answer");button.setAttribute("aria-label",button.title)
   if(setIcon)setIcon(button,"pencil");else button.textContent="✎"
   const nextQ=c.qs[c.qs.indexOf(q)+1]
   if(nextQ&&cursor&&boundaries.has(cursor)){
    const gap=el(body.at(-1)||block,"xr-gap-hit",null,"span")
    gap.title=editingLabel(p,"insert")
    p.readingTargets.set(gap,row)
   }
   const item=this.panels.get(key)
   if(item){
    item.row=row
    if(item.panel.parentElement!==block)block.appendChild(item.panel)
    active.add(key)
   }
   this.setOpen(row,!!item)
  }
  for(const [key,item] of this.panels){
   if(active.has(key))continue
   if(item.form.dirty()&&item.shot.note.path===c.path)continue
   this.close(key)
  }
  // The small end control exists only at the actual end, never at a virtual page boundary.
  const last=rows.at(-1)
  if(last&&last.q===c.qs.at(-1)){
   const end=el(sizer,"xr-create-here")
   const add=keyboardButton(end,"xr-new-question",editingLabel(p,"new"),()=>openWriteDialog(p,"new",null,c.path))
   add.setAttribute("aria-label",editingLabel(p,"new"))
  }
  this.layout()
 }
}

// Only the question outline is saved. Answers and line positions are never part of it.

module.exports={ReadingMargin,addReadingActions,editingLabel,openWriteDialog};
