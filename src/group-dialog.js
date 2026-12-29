'use strict';
const {el,keyboardButton}=require('./elements')
const {studyGroupEditor}=require('./group-controls')
const {compact,groupIds,labelOf}=require('./groups')
const {localText}=require('./language')
const {Modal,Notice,setIcon}=require('obsidian')



class GroupDialog extends (Modal||class{}){
 constructor(plugin,mode,group,seed){
  super(plugin.app);this.p=plugin;this.mode=mode;this.group=group;this.seed=seed
 }
 onOpen(){
  // A group editor opened from a small Learn popout needs the full workspace.
  const doc=this.p.app.workspace?.containerEl?.ownerDocument
  if(this.containerEl&&doc?.body&&this.containerEl.ownerDocument!==doc){
   doc.body.appendChild(this.containerEl)
   doc.defaultView?.focus?.()
  }
  this.modalEl.lang=this.p.guideLang
  this.modalEl.classList.add("xr-modal")
  this.contentEl.classList.add("xr-dialog")
  if(this.mode==="pick")this.pick()
  else if(this.mode==="missing"){
   this.setTitle(this.group.name)
   this.recover(this.seed,()=>this.close())
  }else this.edit()
 }
 onClose(){
  if(this.p.dialog===this)this.p.dialog=null
  this.contentEl.replaceChildren()
 }
 recover(lost,back){
  const p=this.p,t=localText(p),root=this.contentEl,deck=this.group
  root.querySelector(".xr-recovery")?.remove()
  root.classList.add("xr-recovering")
  const page=el(root,"xr-recovery")
  const quit=path=>{root.classList.remove("xr-recovering");page.remove();back(path)}
  const rows=p.missingIn(deck.id)
  if(!lost&&rows.length===1)lost=rows[0]
  if(!lost){
   for(const item of rows)keyboardButton(page,"xr-pick-row",item.path,()=>this.recover(item,back))
   return
  }
  const icon=el(page,"xr-lost-icon")
  if(setIcon)setIcon(icon,"file-question")
  el(page,"xr-lost-title",t("找不到文件","File not found"))
  el(page,"xr-lost-path",lost.path)
  const choices=el(page,"xr-recovery-choices")
  const choose=keyboardButton(page,"mod-cta",t("重新选择文件","Choose file"),()=>{
   choices.replaceChildren()
   const matches=p.items.filter(note=>p.availableFor(lost,note))
   if(!matches.length)el(choices,"xr-empty",t("没有找到题目一致且尚未入组的笔记。","No ungrouped note has the same questions."))
   for(const note of matches){
    const button=keyboardButton(choices,"xr-pick-row",note.path,async()=>{
     button.disabled=true
     if(await p.reconnect(lost,note)){quit(note.path);return}
     button.disabled=false
     if(Notice)new Notice(t("文件已变化，请重新选择。","The file changed. Choose it again."))
    })
    button.setAttribute("aria-label",t("关联并恢复打卡记录 ","Reconnect and restore reviews for ")+note.path)
   }
   choose.hidden=true
  })
  const actions=el(page,"xr-actions")
  keyboardButton(actions,"xr-link",t("移出本组","Remove from group"),()=>{
   const ids=groupIds(p.s.groups[lost.key])
   if(ids.includes(deck.id))p.assign(lost.key,false,compact(ids.filter(id=>id!==deck.id)))
   quit()
  })
  keyboardButton(actions,"xr-link",t("返回","Back"),()=>quit())
 }
 pick(){
  const p=this.p,root=this.contentEl,c=this.seed,t=localText(p)
  this.modalEl.classList.add("xr-quick")
  this.setTitle(c?t("本篇分组","Group this note"):t("管理背诵组","Manage review groups"))
  if(c)el(root,"xr-file-caption",labelOf(c.path))
  const section=el(root,"xr-picker")
  const bind=(key,fn)=>this.scope.register([],key,e=>{
   if(!e.repeat&&!e.isComposing)fn()
   return false
  })
  const jump=()=>{this.close();p.editGroup(null,c)}
  p.s.decks.forEach((deck,i)=>{
   const pick=()=>{this.close();if(c)p.toggleFile(c.path,deck.id);else p.editGroup(deck)}
   const row=keyboardButton(section,"xr-pick-row","",pick)
   const has=c?.members.includes(deck.id)
   el(row,"xr-key",i<9?String(i+1):"","kbd")
   el(row,"xr-name",deck.name,"span")
   const action=el(row,"xr-pick-action",null,"span")
   action.setAttribute("aria-hidden","true")
   if(setIcon)setIcon(action,c?(has?"check":"plus"):"pencil")
   else action.textContent=c?(has?"✓":"＋"):"✎"
   if(c)row.setAttribute("aria-pressed",String(has))
   row.classList.toggle("is-member",!!has)
   row.title=c?(has?t("从此组移出当前章","Remove this note from the group"):t("将当前章加入此组","Add this note to the group")):t("管理此组","Manage this group")
   row.setAttribute("aria-label",deck.name+" "+row.title)
   if(i<9)bind(String(i+1),pick)
  })
  const create=keyboardButton(root,"xr-pick-row xr-new-row","",jump)
  el(create,"xr-key","C","kbd");el(create,"xr-name",t("新建组","New group"),"span")
  bind("c",jump)
  const rows=[...root.querySelectorAll("button.xr-pick-row")]
  for(const [key,d] of [["ArrowDown",1],["ArrowUp",-1]])bind(key,()=>{
   const i=rows.indexOf(root.ownerDocument.activeElement)
   rows[(i+d+rows.length)%rows.length].focus()
  })
  rows[0]?.focus({preventScroll:true})
 }
 addDeletion(deck,actions,footer){
  const p=this.p,root=this.contentEl,t=localText(p)
  const confirm=el(root,"xr-actions xr-confirm");confirm.hidden=true
  el(confirm,"xr-confirm-name",t("删除背诵组「"+deck.name+"」？","Delete the group “"+deck.name+"”?"))
  const option=el(confirm,"xr-delete-option",null,"label")
  const clear=el(option,"xr-clear-progress",null,"input");clear.type="checkbox"
  const label=el(option,"",null,"span")
  el(confirm,"xr-tally",t("笔记原文和免背设置都会保留。若笔记还在其他组中，它的打卡记录也会保留。",
   "Your notes and exclusions will be kept. Notes that also belong to another group will keep their review history."))
  const error=el(confirm,"xr-validation");error.setAttribute("role","alert");error.hidden=true
  const buttons=el(confirm,"xr-action-buttons")
  let version
  const update=()=>{
   submit.textContent=clear.checked?t("删除组并清除记录","Delete group and progress"):t("仅删除组","Delete group only")
  }
  const reset=()=>{
   version=p.version
   const {keys,unmatched}=p.groupProgress(deck.id)
   const count=keys.length+unmatched.size
   clear.disabled=!count
   clear.checked=false
   label.textContent=count?t("同时永久清除本组独有的 "+count+" 条打卡记录",
    "Permanently delete "+count+(count===1?" review record":" review records")+" unique to this group"):
    t("没有本组独有的打卡记录可清除。","This group has no progress records of its own.")
   update()
  }
  const show=visible=>{
   root.classList.toggle("xr-deleting",visible)
   confirm.hidden=!visible
   footer.hidden=visible
   error.hidden=true
  }
  const remove=keyboardButton(actions,"xr-remove",t("删除组","Delete group"),()=>{
   reset();show(true);back.focus()
  })
  const back=keyboardButton(buttons,"xr-cancel",t("取消","Cancel"),()=>{if(this.mode==="delete")this.close();else{show(false);remove.focus()}})
  const submit=keyboardButton(buttons,"mod-warning","",async()=>{
   if(submit.disabled||confirm.hidden)return
   submit.disabled=back.disabled=clear.disabled=true
   error.hidden=true
   try{
    await p.deleteGroup(deck.id,clear.checked,version)
    if(p.dialog===this)this.close()
   }catch{
    if(p.dialog!==this)return
    error.textContent=p.version===version?t("删除未保存，请重试。","Could not save the deletion. Please try again."):
     t("分组或进度已变化，请重新确认。","The group or progress changed. Please review your choice again.")
    error.hidden=false
    reset()
    submit.disabled=back.disabled=false
    back.focus()
   }
  })
  clear.onchange=update
 }
 edit(){
  const p=this.p,deck=this.group,t=localText(p)
  const notes=p.items.filter(c=>!c.blocked).sort((a,b)=>a.path.localeCompare(b.path,p.guideLang,{numeric:true}))
  const selected=new Set(deck?notes.filter(c=>c.members.includes(deck.id)).map(c=>c.path):this.seed?[this.seed.path]:[])
  studyGroupEditor(this,{
   deck,notes,selected,t,groups:p.s.decks,seed:this.seed,focus:this.mode,
   title:deck?t("管理背诵组","Manage review group"):t("新建背诵组","New review group"),
   groupLabel:t("背诵组名称","Group name"),
   counts:new Map(notes.map(c=>[c.path,p.availableCount(c)])),
   missingIn:id=>p.missingIn(id),
   recover:(lost,done)=>this.recover(lost,path=>done(path,path?p.availableCount(p.idx.get(path)):0)),
   addDeletion:this.mode==="notes"?null:(...args)=>this.addDeletion(...args),
   commitGroup:(name,checked)=>{p.commitGroup(deck,name,notes,checked)}
  })
 }
}

module.exports={GroupDialog};
