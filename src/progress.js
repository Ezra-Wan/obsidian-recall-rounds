'use strict';
// Study methods for marks, favourites and persistence.
const {analyse,legacyByFile,matchingRules,rematch}=require('./parser')
const {titleGroups,useLowestMarks}=require('./title-sync')

module.exports={
 group(c){return c.def},
 mark(q){return q.conflict?0:(this.s.marks[q.key]??0)},
 isFavorite(q){return !q.conflict&&this.s.favorites?.[q.key]===true},
 setFavorite(q,on){
  if(q.conflict||!this.valid(q)||this.skipped(q)||this.isFavorite(q)===on)return
  if(on)(this.s.favorites??={})[q.key]=true
  else delete this.s.favorites[q.key]
  this.save()
 },
 favoriteCount(notes){
  let count=0
  for(const note of notes)if(note.def&&!note.blocked)for(const q of note.qs){
   if(this.isFavorite(q)&&!this.skipped(q))count++
  }
  return count
 },
 setMark(q,next){
  if(!this.valid(q)||q.conflict||this.skipped(q)||!Number.isInteger(next)||next<0||next>3)return
  const peers=this.sharedTitles?.get(q.syncTitle)
  this.s.marks[q.key]=next
  if(peers?.some(row=>row.key===q.key))for(const row of peers)this.s.marks[row.key]=next
  this.save()
 },
 schedule(){
  if(!this.dead&&this.studyVisible!==false&&!this.frame)this.frame=this.document?.defaultView?.requestAnimationFrame?.(()=>{
   this.frame=null
   this.paint()
  })
 },
 availableCount(note){
  return !note||note.blocked?0:note.qs.filter(q=>!this.skipped(q)).length
 },
 stats(cs){
  const qs=cs.filter(c=>c.members?.length&&!c.blocked).flatMap(c=>c.qs).filter(q=>!this.skipped(q))
  const rounds=[1,2,3].map(i=>qs.filter(q=>this.mark(q)>=i).length)
  return {n:qs.length,d:rounds[0],rounds}
 },
 // Stage matching and any conflict cleanup together. Never publish a draft
 // to the live index or to a later check-in if writing the settings fails.
 savePreferences(patch,reindex=false,review=null,sync=null){
  const version=this.version
  const write=this.queue.then(async()=>{
   if(this.dead||version!==this.version)throw Error("Review state changed")
   // A partial scan cannot predict collisions or retain the records needed for undo.
   if(patch.matching){
    const files=this.app.vault.getMarkdownFiles()
    const incomplete=files.some(file=>{
     const cached=this.raw.get(file.path)
     if(!cached||cached.failed||cached.stamp!==this.stamp(file))return true
     return cached.list.pending&&rematch(cached.list,{...this.s.options,...patch}).length>0
    })
    if(incomplete)throw Object.assign(Error("Index pending"),{code:"INDEX_PENDING"})
   }
   const draft=JSON.parse(JSON.stringify(this.s))
   const prior=this.s.pendingRules
   if(sync){
    if(!draft.pendingTitleSync||this.s.pendingTitleSync!==sync.pending)throw Error("Synchronization changed")
    if(sync.action==="restore"){
     for(const [key,value] of Object.entries(draft.pendingTitleSync.marks)){
      if(value===null)delete draft.marks[key]
      else draft.marks[key]=value
     }
    }
    delete draft.pendingTitleSync
   }
   if(review==="start"&&prior)throw Error("Unresolved rule change")
   if(review==="keep"||review==="restore"){
    if(!prior)throw Error("No pending rule change")
    if(review==="restore")this.restoreDisplaced(draft)
    delete draft.pendingRules
   }
   Object.assign(draft.options,patch)
   if(reindex){
    const old=legacyByFile(draft)
    let count=0
    const analyzed=[]
    for(const [path,x] of this.raw){
     const note=analyse({path},x.list,draft,old)
     analyzed.push(note)
     if(note.def)for(const q of note.qs)if(!this.skipped(q,draft))count++
    }
    if(draft.options.syncByTitle){
     const {grouped,incomplete}=titleGroups(this,analyzed,draft)
     if(patch.syncByTitle&&!this.s.options.syncByTitle&&incomplete)throw Object.assign(Error("Index pending"),{code:"INDEX_PENDING"})
     if(patch.syncByTitle&&!this.s.options.syncByTitle)draft.pendingTitleSync??={marks:{},count:0}
     useLowestMarks(draft,grouped)
    }
    if(review==="start"){
     const before=matchingRules(this.s.options)
     const removed={marks:{},skip:{}}
     for(const field of ["marks","skip"]){
      for(const [key,value] of Object.entries(this.s[field])){
       if(!Object.hasOwn(draft[field],key)&&key.startsWith("["))removed[field][key]=value
      }
     }
     const from=this.stats(this.items.filter(c=>c.def)).n
     draft.pendingRules={before,from,to:count,removed}
    }
   }
   await this.saveData(draft)
   if(this.dead)return
   if(version!==this.version){
    // A vault event arrived during the write. Preserve the newer state.
    this.persist()
    throw Error("Review state changed")
   }
   this.error=false
   Object.assign(this.s.options,patch)
   if(draft.pendingTitleSync)this.s.pendingTitleSync=draft.pendingTitleSync
   else if(sync)delete this.s.pendingTitleSync
   if(review==="start")this.s.pendingRules=draft.pendingRules
   else if(review)delete this.s.pendingRules
   if(reindex){
    for(const field of ["marks","skip","sections","legacySections","unmatched"]){
     if(field in draft)this.s[field]=draft[field]
    }
    this.changeRules=!!patch.matching
    try{this.reindex()}finally{this.changeRules=false}
   }else this.invalidate()
   this.showSyncBanner()
  })
  // Keep later vault writes running even if this dialog reports a failure.
  this.queue=write.catch(()=>{})
  return write
 },
 save(reindex=false){
  this.error=false
  if(reindex)this.reindex()
  else this.invalidate()
  this.persist()
 },
 persist(){
  if(!this.queue||!this.saveData)return
  const copy=JSON.parse(JSON.stringify(this.s))
  this.queue=this.queue.then(()=>this.saveData(copy)).catch(()=>{this.error=true;this.paint()})
 },
}
