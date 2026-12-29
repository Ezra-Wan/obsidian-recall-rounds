'use strict';
// Matching rules, scope and exclusions.
const {analyse,legacyByFile,matchingRules}=require('./parser')

module.exports={
 restoreDisplaced(draft){
  // Restore only records that matching displaced, never later changes to the same key.
  for(const field of ["marks","skip"]){
   const entries=this.s.pendingRules?.removed?.[field]
   if(!entries)continue
   for(const [key,value] of Object.entries(entries)){
    if(!Object.hasOwn(draft[field],key))draft[field][key]=value
   }
  }
 },
 previewMatching(value,scope={},restore=false){
  // Analyse a separate state: even duplicate cleanup and legacy upgrades stay private.
  const options={...this.s.options,...scope,matching:matchingRules(value)}
  if(!restore&&Object.keys(scope).every(k=>scope[k]===this.s.options[k])&&JSON.stringify(options.matching)===JSON.stringify(matchingRules(this.s.options))){
   let total=0,conflicts=0
   for(const c of this.idx.values())if(c.def)for(const q of c.qs){
    if(this.skipped(q))continue
    total++
    if(q.conflict)conflicts++
   }
   return {total,conflicts,newConflicts:0}
  }
  const draft={...this.s,options,unmatched:[]}
  for(const field of ["marks","skip","sections","legacySections"])draft[field]={...this.s[field]}
  if(restore)this.restoreDisplaced(draft)
  const old=legacyByFile(draft)
  let total=0,conflicts=0,newConflicts=0
  for(const [path,{list}] of this.raw){
   const next=analyse({path},list,draft,old)
   const prev=this.idx.get(path)
   const previous=new Set(prev?.entries.filter(q=>q.conflict).map(q=>q.line))
   for(const row of next.entries)if(row.conflict&&!previous.has(row.line))newConflicts++
   if(next.def)for(const q of next.qs)if(!this.skipped(q,draft)){
    total++
    if(q.conflict)conflicts++
   }
  }
  return {total,conflicts,newConflicts}
 },
 applyMatching(value,patch={}){
  return this.savePreferences({...patch,matching:matchingRules(value)},true)
 },
 overall(q,state=this.s){
  const mode=state.documents?.[q.path]
  if(mode!=null)return mode
  if(q.sectionKey&&!state.legacySections?.[q.sectionKey])return state.sections[q.sectionKey]
 },
 skipped(q,state=this.s){
  const mode=this.overall(q,state)
  if(mode!=null)return mode
  return (!q.conflict?state.skip[q.key]:null)??(q.sectionKey?state.sections[q.sectionKey]:false)??false
 },
 valid(row){
  const current=this.idx.get(row.path)
  return !this.dead&&this.studyVisible!==false&&!!current?.def&&current.rev===row.rev&&
    current.entries.some(r=>r.line===row.line&&r.key===row.key&&r.sectionKey===row.sectionKey)
 },
 setQuestion(q,skip){
  if(q.conflict||!this.valid(q)||this.overall(q)!=null)return
  if(skip==null)delete this.s.skip[q.key]
  else this.s.skip[q.key]=skip
  this.save()
 },
 setDocument(c,mode){
  if(!c||this.dead||this.studyVisible===false||!this.idx.get(c.path)?.def||c.rev!==this.idx.get(c.path).rev)return
  if(mode==null)delete this.s.documents[c.path]
  else this.s.documents[c.path]=mode
  this.save(true)
 },
 setSection(c,row,mode){
  const key=row.sectionKey
  if(!key||row.ambiguousSection||!this.valid(row)||this.s.documents[c.path]!=null)return
  delete this.s.legacySections[key]
  if(mode==null)delete this.s.sections[key]
  else this.s.sections[key]=mode
  this.save(true)
 },
}
