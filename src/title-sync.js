'use strict';
const {groupIds}=require('./groups')

function titleGroups(p,notes=p.items,s=p.s){
 const grouped=new Map()
 let affected=0,incomplete=p.indexed===false
 for(const [path,rec] of p.raw){
  if(!groupIds(s.groups[path]).length&&!p.idx.get(path)?.def)continue
  if(rec.failed||rec.list.pending&&rec.list.rev?.trim()||p.noteEdits?.has(path))incomplete=true
 }
 for(const c of notes){
  if(!c.def||c.blocked||p.raw.get(c.path)?.list.pending||p.noteEdits?.has(c.path))continue
  for(const q of c.qs){
   if(!q.syncTitle||p.skipped(q,s))continue
   const key=q.syncTitle
   if(!grouped.has(key))grouped.set(key,[])
   grouped.get(key).push(q)
  }
 }
 for(const [key,rows] of grouped){
  if(rows.length<2)grouped.delete(key)
  else affected+=rows.length
 }
 return {grouped,affected,incomplete}
}
function useLowestMarks(state,grouped){
 let dirty=false
 for(const rows of grouped.values()){
  // Capture just the participating keys before their first shared write.
  // An absent check count and a stored zero are deliberately distinct.
  const undo=state.pendingTitleSync
  if(undo)for(const row of rows)if(!Object.hasOwn(undo.marks,row.base)){
   undo.marks[row.base]=state.marks[row.base]??null
   undo.count++
   dirty=true
  }
  let low=3
  for(const row of rows)low=Math.min(low,state.marks[row.base]??0)
  for(const row of rows)if((state.marks[row.base]??0)>low){
   state.marks[row.base]=low;dirty=true
  }
 }
 if(state.pendingTitleSync){
  let physical=0
  for(const rows of grouped.values())physical+=rows.length
  if(state.pendingTitleSync.count<physical){state.pendingTitleSync.count=physical;dirty=true}
 }
 return dirty
}

module.exports={titleGroups,useLowestMarks};
