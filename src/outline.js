'use strict';

function questionOutline(note){
 return note.entries.filter(row=>row.base).map(row=>JSON.parse(row.base).slice(2))
}
function outlineKey(path,row){return JSON.stringify([path,"q",...row])}
function sameOutline(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function renamedChapters(path,before,after,marks){
 const key=r=>outlineKey(path,r)
 const now=new Set(after.map(key)),lost=new Set(before.map(key).filter(k=>marks[k]>0&&!now.has(k)))
 if(!lost.size)return {moves:[],unresolved:0}
 // A proposed chapter must be unique in both versions, with exactly the
 // same parent, question order, formats and subheadings below its new name.
 function sections(rows){
  const byName=new Map(),byShape=new Map()
  for(const row of rows){
   const [parents,name,format]=row
   for(let i=0;i<parents.length;i++){
    const prefix=JSON.stringify(parents.slice(0,i+1))
    let part=byName.get(prefix)
    if(!part)byName.set(prefix,part={prefix,parent:parents.slice(0,i),level:parents[i][0],content:[],keys:[]})
    part.content.push([parents.slice(i+1),name,format])
    part.keys.push(key(row))
   }
  }
  for(const part of byName.values()){
   const shape=JSON.stringify([part.parent,part.level,part.content])
   byShape.set(shape,byShape.has(shape)?null:part)
  }
  return {byName,byShape}
 }
 const a=sections(before),b=sections(after),moves=[]
 for(const [shape,old] of a.byShape){
  const next=b.byShape.get(shape)
  if(!old||!next||b.byName.has(old.prefix)||a.byName.has(next.prefix))continue
  if(new Set(old.keys).size!==old.keys.length)continue
  old.keys.forEach((source,i)=>{
   const target=next.keys[i]
   if(!lost.has(source)||Object.hasOwn(marks,target))return
   lost.delete(source)
   moves.push([source,target,marks[source]])
  })
 }
 return {moves,unresolved:lost.size}
}

// Each group contains individual vault paths. A folder only selects its present descendants.

module.exports={outlineKey,questionOutline,renamedChapters,sameOutline};
