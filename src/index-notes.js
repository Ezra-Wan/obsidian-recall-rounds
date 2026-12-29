'use strict';
// Track files, compare outlines and rebuild the in-memory index.
const {upgradeTitleKeys}=require('./edit')
const {el,keyboardButton}=require('./elements')
const {compact,groupIds,labelOf}=require('./groups')
const {localText}=require('./language')
const {Notice}=require('obsidian')
const {outlineKey,questionOutline,renamedChapters,sameOutline}=require('./outline')
const {analyse,headers,legacyByFile,mapRecordPath,rematch,revision}=require('./parser')
const {titleGroups,useLowestMarks}=require('./title-sync')

module.exports={
 assign(path,folder,i){
  if(this.dead||this.studyVisible===false)return
  const key=folder?(path.endsWith("/")?path:path+"/"):path
  const map=folder?this.s.folders:this.s.groups
  if(folder){
   for(const c of this.folderNotes(path))this.s.groups[c.path]=i??0
  }else if(i==null)delete map[key];else map[key]=i
  this.save(true)
 },
 // Archived, unmatched records follow their note through moves and deletions.
 remapRecords(remap){
  let changed=false
  for(const [field,map] of this.recordMaps()){
   const literal=["groups","folders","documents","pendingGroups","reviewNotes","oldTitlePaths"].includes(field)
   for(const [key,value] of Object.entries(map)){
    const to=literal?remap(key):mapRecordPath(key,remap)
    if(key===to)continue
    delete map[key]
    if(to!==null)map[to]=value
    changed=true
   }
  }
  if(Array.isArray(this.s.unmatched))this.s.unmatched=this.s.unmatched.filter(row=>{
   if(!Array.isArray(row)||!["marks","skip","sections"].includes(row[0]))return true
   const to=mapRecordPath(row[1],remap)
   if(row[1]===to)return true
   changed=true
   if(to===null)return false
   row[1]=to
   return true
  })
  return changed
 },
 *recordMaps(){
  if(this.s.pendingTitleSync)yield ["marks",this.s.pendingTitleSync.marks]
  for(const field of ["groups","folders","documents","pendingGroups","reviewNotes","oldTitlePaths","marks","favorites","skip","sections","legacySections"]){
   yield [field,this.s[field]||{}]
   const removed=this.s.pendingRules?.removed?.[field]
   if(removed)yield [field,removed]
  }
 },
 // Missing files keep their own records in a namespace no vault path can use.
 // A fresh note at the vacated path must never inherit an old note's marks.
 archiveMissing(paths){
  const book=this.s.reviewNotes
  if(!book)return false
  const moved=new Map()
  for(const path of paths){
   const record=book[path]
   if(!record||record.missing)continue
   this.stopEdit(path)
   const key="\u0000review-"+record.id
   if(Object.hasOwn(book,key))continue
   record.missing=path
   moved.set(path,key)
  }
  return !!moved.size&&this.remapRecords(path=>moved.get(path)??path)
 },
 retire(path){
  const inside=p=>p===path||p.startsWith(path+"/")
  const moved=this.archiveMissing(Object.keys(this.s.reviewNotes||{}).filter(inside))
  return this.forget(path)||moved
 },
 missingIn(id){
  const rows=[]
  for(const [key,record] of Object.entries(this.s.reviewNotes||{})){
   if(record.missing&&groupIds(this.s.groups[key]).includes(id))rows.push({key,path:record.missing,id:record.id})
  }
  return rows.sort((a,b)=>a.path.localeCompare(b.path,this.guideLang,{numeric:true}))
 },
 availableFor(lost,note){
  const record=this.s.reviewNotes?.[lost.key],path=note?.path
  if(!record||record.id!==lost.id||!record.missing||!path||!note.qs.length||note.blocked||note.def)return false
  if(this.s.reviewNotes[path]||this.raw.get(path)?.list.pending||!sameOutline(record.rows,questionOutline(note)))return false
  const prefix="["+JSON.stringify(path)+","
  for(const [field,map] of this.recordMaps()){
   if(field==="groups"||field==="folders")continue
   if(Object.hasOwn(map,path)||Object.keys(map).some(k=>k.startsWith(prefix)))return false
  }
  return !(this.s.unmatched||[]).some(row=>typeof row?.[1]==="string"&&row[1].startsWith(prefix))
 },
 async reconnect(lost,note){
  if(this.dead||!this.availableFor(lost,note))return false
  const {vault}=this.app,path=note.path,file=vault.getAbstractFileByPath(path)
  let text
  try{if(file)text=await vault.cachedRead(file)}catch{return false}
  const current=this.idx.get(path)
  if(this.dead||typeof text!=="string"||file.path!==path||vault.getAbstractFileByPath(path)!==file||
   !this.availableFor(lost,current)||current.rev!==revision(text))return false
  const record=this.s.reviewNotes[lost.key]
  this.remapRecords(key=>key===lost.key?path:key)
  delete record.missing
  this.save(true)
  return true
 },
 forget(path){
  const inside=p=>typeof p==="string"&&(p===path||p.startsWith(path+"/"))
  for(const p of [...this.raw.keys()])if(inside(p)){this.raw.delete(p);this.idx.delete(p)}
  return this.remapRecords(p=>inside(p)?null:p)
 },
 rename(old,next){
  if(!old||!next||old===next)return
  ++this.seq
  const remap=p=>typeof p==="string"&&(p===old||p.startsWith(old+"/"))?next+p.slice(old.length):p
  // A folder rename also fires a child event for each moved file.
  // Only retire destination records for sources that are still present.
  let changed=false
  const paths=[...this.raw.keys()].filter(p=>remap(p)!==p)
  for(const p of paths)if(!this.raw.has(remap(p)))changed=this.retire(remap(p))||changed
  for(const [p,rec] of [...this.raw]){
   if(remap(p)===p)continue
   this.stopEdit(p)
   this.raw.delete(p);this.raw.set(remap(p),rec)
  }
  changed=this.remapRecords(remap)||changed
  if(changed)this.save(true);else this.reindex()
 },
 refresh(){
  const win=this.document?.defaultView
  if(!win||this.dead)return
  win.clearTimeout(this.wait)
  this.wait=win.setTimeout(()=>this.loadNotes(),150)
 },
 stopEdit(path){
  const edit=this.noteEdits?.get(path)
  if(!edit)return
  this.noteEdits.delete(path)
  this.document?.defaultView?.clearTimeout(edit.timer)
  edit.notice?.hide?.()
 },
 delayEdit(path,editor){
  const edit=this.noteEdits?.get(path),win=this.document?.defaultView
  if(!edit||!win?.setTimeout)return
  if(editor)edit.editor=editor
  win.clearTimeout(edit.timer)
  edit.timer=win.setTimeout(()=>this.reviewEdit(path,edit),3000)
 },
 watchOutline(c,list){
  const notes=this.s.reviewNotes,path=c.path
  if(!notes||list.pending)return
  const saved=notes[path]
  if(!c.def||c.blocked||!saved&&!c.qs.length){this.stopEdit(path);return}
  const rows=questionOutline(c)
  if(!saved){
   notes[path]={id:this.s.nextReviewNote=(this.s.nextReviewNote||0)+1,rows}
   c.dirty=true
   return
  }
  if(sameOutline(saved.rows,rows)){this.stopEdit(path);return}
  const noLostMarks=!saved.rows.some(r=>this.s.marks[outlineKey(path,r)]>0)
  if(this.changeRules||!this.document?.defaultView?.setTimeout||noLostMarks&&!this.s.options.syncByTitle){
   this.stopEdit(path)
   saved.rows=rows;c.dirty=true
   return
  }
  this.noteEdits??=new Map()
  const previous=this.noteEdits.get(path)
  if(previous&&sameOutline(previous.rows,rows)){
   if(!previous.notice)this.delayEdit(path)
   return
  }
  this.stopEdit(path)
  this.noteEdits.set(path,{id:saved.id,rows,editor:previous?.editor})
  this.delayEdit(path)
 },
 editIsCurrent(path,edit){
  if(this.dead||this.noteEdits?.get(path)!==edit||this.s.reviewNotes[path]?.id!==edit.id)return false
  const list=this.raw.get(path)?.list
  if(!list||list.pending)return false
  if(edit.editor?.getValue){
   try{if(revision(edit.editor.getValue())!==list.rev)return false}catch{return false}
  }
  return true
 },
 finishEdit(path,edit,restore=false){
  if(!this.editIsCurrent(path,edit))return false
  const record=this.s.reviewNotes[path]
  if(restore){
   const {moves}=renamedChapters(path,record.rows,edit.rows,this.s.marks)
   if(!sameOutline(moves,edit.moves)){
    this.stopEdit(path)
    this.watchOutline(this.idx.get(path),this.raw.get(path).list)
    return false
   }
   for(const [from,to,count] of moves){
    this.s.marks[to]=count
    delete this.s.marks[from]
    if(this.s.favorites?.[from]){this.s.favorites[to]=true;delete this.s.favorites[from]}
    const snapshot=this.s.pendingTitleSync?.marks
    if(snapshot&&Object.hasOwn(snapshot,from)&&!Object.hasOwn(snapshot,to)){
     snapshot[to]=snapshot[from]
     delete snapshot[from]
    }
   }
  }
  record.rows=edit.rows
  this.stopEdit(path)
  this.save()
  return true
 },
 reviewEdit(path,edit){
  if(!this.editIsCurrent(path,edit)||edit.notice)return
  const record=this.s.reviewNotes[path],t=localText(this)
  const {moves,unresolved}=renamedChapters(path,record.rows,edit.rows,this.s.marks)
  const name=labelOf(path)
  if(!moves.length||!Notice||!this.document.createDocumentFragment){
   if(unresolved&&Notice)new Notice(t("《"+name+"》有 "+unresolved+" 道题暂时对不上原来的打卡记录，请核对题名和章节。",
    unresolved+" questions in “"+name+"” no longer match their reviews. Check titles and sections."),7000)
   this.finishEdit(path,edit)
   return
  }
  edit.moves=moves
  const fragment=this.document.createDocumentFragment(),bar=el(fragment,"xr-keep-checks")
  const text=t("《"+name+"》的章节名称已更改，保留这 "+moves.length+" 道题的打卡记录吗？",
   "Section renamed in “"+name+"”. Keep reviews for "+moves.length+" questions?")
  el(bar,"xr-keep-message",text+(unresolved?t(" 另有 "+unresolved+" 道题需核对。"," Check "+unresolved+" other questions."):""),"span")
  keyboardButton(bar,"xr-keep mod-cta",t("保留","Keep"),()=>this.finishEdit(path,edit,true))
  const dismiss=keyboardButton(bar,"xr-dismiss","×",()=>this.finishEdit(path,edit))
  dismiss.setAttribute("aria-label",t("关闭并保留旧记录","Dismiss and keep the old records separate"))
  bar.onclick=e=>e.stopPropagation()
  edit.notice=new Notice(fragment,0)
 },
 beginManualGroups(stored){
  const s=this.s
  // Pin only notes present at upgrade. An old folder preference never applies to a future file.
  if(!stored.reviewNotes&&Object.keys(stored).length){
   s.options.autoGroup=stored.options?.autoGroup??1
   for(const file of this.app.vault.getMarkdownFiles()){
    if(s.groups[file.path]!=null)continue
    const ids=this.folderGroups(file.path.split("/").slice(0,-1).join("/"))
    if(ids.length)(s.pendingGroups??={})[file.path]=compact(ids)
   }
   this.pinExisting=true
  }
  if(!s.fullTitles){
   for(const map of [s.marks,s.skip,...Object.values(s.pendingRules?.removed||{})]){
    for(const key of Object.keys(map)){
     let row
     try{row=JSON.parse(key)}catch{continue}
     if(row?.[1]==="q"&&row.length===5)(s.oldTitlePaths??={})[row[0]]=true
    }
   }
   s.fullTitles=true
  }
  s.reviewNotes??={}
  s.options.autoGroup=0
  s.folders={}
 },
 pinPreviousGroup(path,c,list){
  const s=this.s,pending=s.pendingGroups
  if(!pending||!Object.hasOwn(pending,path)||list.pending&&list.rev?.trim())return
  if(s.groups[path]==null&&c.qs.length&&!c.blocked){
   s.groups[path]=pending[path]
   c.members=groupIds(s.groups[path]);c.def=c.members[0]||0;c.manual=true
  }
  delete pending[path]
  c.dirty=true
 },
 index(f,list,old){
  const c=analyse(f,list,this.s,old)
  upgradeTitleKeys(this.s,c,list)
  this.pinPreviousGroup(f.path,c,list)
  this.watchOutline(c,list)
  // A duplicate resolved by editing the note must not acquire an old checkmark on undo.
  if(!list.pending&&this.s.pendingRules){
   const prefix="["+JSON.stringify(f.path)+',"q",'
   for(const records of Object.values(this.s.pendingRules.removed)){
    for(const key of Object.keys(records)){
     if(key.startsWith(prefix)&&!c.entries.some(r=>r.base===key&&r.conflict)){
      delete records[key]
      c.dirty=true
     }
    }
   }
  }
  if(!list.length&&(list.pending||!c.def))this.idx.delete(f.path)
  else this.idx.set(f.path,c)
  return c.dirty
 },
 stamp(f){return f.stat?f.stat.mtime+":"+f.stat.size:null},
 async loadNotes(){
  if(this.dead)return
  const seq=++this.seq,cache=this.app.metadataCache,v=this.app.vault,files=v.getMarkdownFiles()
  const live=new Set(files.map(f=>f.path)),failed=[]
  const missing=Object.keys(this.s.reviewNotes||{}).filter(path=>!live.has(path)&&!this.s.reviewNotes[path].missing)
  let lost=this.archiveMissing(missing)
  for(const path of [...this.raw.keys()])if(!live.has(path))lost=this.forget(path)||lost
  if(lost)this.persist()
  for(let i=0;i<files.length;i+=12){
   if(this.dead||this.seq!==seq)return
   await Promise.all(files.slice(i,i+12).map(async f=>{
    const path=f.path,stamp=this.stamp(f),cached=this.raw.get(path)
    const meta=cache?.getFileCache(f)
    if(cached&&!cached.failed&&cached.stamp===stamp&&(!cached.list.pending||!meta?.sections))return
    try{
     const text=await v.cachedRead(f)
     if(!this.dead&&this.seq===seq&&path===f.path&&stamp===this.stamp(f)&&this.raw.get(path)===cached){
      const current=cache?.getFileCache(f)
      const list=headers(text,current,this.s.options)
      list.pending=!!text.trim()&&!!cache?.getFileCache&&!current?.sections
      this.raw.set(path,{stamp,list})
     }
    }catch{
     // A read error is not a deletion. Suppress obsolete rows while keeping
     // path, marks and memberships intact. Never supersede a newer cache event.
     if(this.dead||this.seq!==seq||f.path!==path||stamp!==this.stamp(f)||this.raw.get(path)!==cached)return
     const list=[]
     list.pending=true
     this.raw.set(path,{stamp,list,failed:true})
     this.idx.delete(path)
     if(!cached?.failed)failed.push(path)
    }
   }))
  }
  if(this.dead||this.seq!==seq)return
  this.indexed=true
  this.reindex()
  if(failed.length&&Notice){
   const name=failed.length===1?failed[0]:localText(this)(failed.length+" 篇笔记",failed.length+" notes")
   new Notice(localText(this)("暂时无法读取 "+name+"，已保留背诵进度。","Could not read "+name+". Review progress was kept."))
  }
 },
 reindex(){
  this.idx.clear()
  let dirty=false
  const old=legacyByFile(this.s)
  for(const [path,x] of this.raw){
   x.list=rematch(x.list,this.s.options)
   dirty=this.index({path},x.list,old)||dirty
  }
  if(this.s.pendingGroups&&!Object.keys(this.s.pendingGroups).length)delete this.s.pendingGroups
  if(this.pinExisting||dirty){this.pinExisting=false;this.persist()}
  this.invalidate()
 },
 invalidate(){
  if(this.dead)return
  this.items=[...this.idx.values()].filter(c=>c.qs.length)
  this.version++
  this.sharedTitles=null
  if(this.s.options.syncByTitle){
   this.sharedTitles=titleGroups(this).grouped
   if(useLowestMarks(this.s,this.sharedTitles))this.persist()
  }
  this.refreshSyncNotice?.()
  this.studyArea?.changed?.()
  this.paint()
  this.redraw?.()
 },
}
