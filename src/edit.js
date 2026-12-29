'use strict';
// Verify a note snapshot and change only the matched question.
const {questionOutline,sameOutline}=require('./outline')
const {analyse,canon,headers,marker,matchingRules,revision}=require('./parser')
const {quoteRemark,writingParts}=require('./remark')

function renderQuestionEdit(note,q,values,lang){
 const {lines,remark,answer}=writingParts(note,q)
 if(values.answer!==undefined&&values.answer!==answer.value){
  const text=revision(values.answer).replace(/^\n+|\n+$/g,"")
  const block=text?text.split("\n"):[]
  if(answer.quoted)lines.splice(answer.start+1,answer.end-answer.start-1,...(text?quoteRemark(text):[]))
  else if(answer.start===answer.end){
   if(block.length){
    if(lines[answer.start-1]?.trim())block.unshift("")
    if(lines[answer.start]?.trim()||note.rev.endsWith("\n"))block.push("")
    lines.splice(answer.start,0,...block)
   }
  }else lines.splice(answer.start,answer.end-answer.start,...block)
 }
 const text=revision(values.remark??remark?.value??"").replace(/^\n+|\n+$/g,"")
 if(text!==(remark?.value??"")){
  if(remark){
   if(text.trim())lines.splice(remark.start+1,remark.end-remark.start-1,...quoteRemark(text))
   else{
    let from=remark.start,to=remark.end
    if(from>q.line+1&&lines[from-1]==="")from--
    else if(from===q.line+1&&lines[to]===""&&to+1<lines.length)to++
    lines.splice(from,to-from)
   }
  }else if(text.trim()){
   const heading=lang==="en"?"> [!note]- Recall notes":"> [!note]- 背诵备注"
   // Keep the original gap after the title when the remark is later removed.
   const add=[heading,...quoteRemark(text)]
   if(lines[q.line+1]?.trim())add.push("")
   else add.unshift("")
   lines.splice(q.line+1,0,...add)
  }
 }
 return lines.join("\n")
}
// The line is a hint for this edit only. It never becomes a persistent review key.
function questionPosition(note,q){
 const rows=note.entries.filter(row=>row.base)
 const i=rows.findIndex(row=>row.line===q.line&&row.base===q.base)
 if(i<0)return null
 const lines=note.rev.split("\n")
 const windows=rows.map((row,k)=>row.base===q.base?[rows[k-1]?.base||null,row.base,rows[k+1]?.base||null]:null)
 const window=windows[i]
 return {line:q.line,source:lines[q.line],window,unique:windows.filter(w=>w&&sameOutline(w,window)).length===1}
}
function findEditedQuestion(note,anchor,unchanged){
 const rows=note.entries.filter(row=>row.base)
 const [prev,base,next]=anchor.window
 const matches=(q,i)=>q.base===base&&!q.conflict&&!q.excluded&&
   (rows[i-1]?.base||null)===prev&&(rows[i+1]?.base||null)===next
 const near=rows.findIndex(row=>row.line===anchor.line)
 let row=near>=0&&matches(rows[near],near)?rows[near]:null
 if(!unchanged){
  // An offset alone cannot disambiguate two copies, even when the old line still matches.
  const candidates=rows.filter(matches)
  if(!anchor.unique||candidates.length!==1)throw Error("STALE_NOTE")
  row=candidates[0]
 }
 if(!row||note.rev.split("\n")[row.line]!==anchor.source)throw Error("STALE_NOTE")
 return row
}
function makeEditSnapshot(p,q){
 const note=p.idx.get(q.path)
 if(!note||!p.valid(q)||q.conflict||p.raw.get(q.path)?.list.pending)return null
 const file=p.app.vault.getAbstractFileByPath(q.path)
 const anchor=questionPosition(note,q)
 if(!anchor||!file)return null
 const {remark,answer}=writingParts(note,q)
 return {file,note,q,anchor,identity:p.s.reviewNotes?.[q.path]?.id,rules:matchingRules(p.s.options),
  values:{remark:remark?.value||"",answer:answer.value}}
}
// A changed paragraph is accepted only against its own original text. Edits
// elsewhere in the answer may coexist, but no fuzzy word replacement is used.
function mergeReadingText(original,wanted,current){
 wanted=revision(wanted)
 if(wanted===original||current===wanted)return current
 if(current===original)return wanted
 const split=text=>text.split(/(\n(?:[ \t]*\n)+)/)
 const base=split(original),draft=split(wanted),latest=split(current)
 if(base.length!==draft.length||base.length!==latest.length)throw Error("STALE_NOTE")
 for(let i=0;i<base.length;i++){
  if(base[i]===draft[i]||latest[i]===draft[i])continue
  if(i%2||latest[i]!==base[i]||!base[i].trim()||
     base.indexOf(base[i])!==base.lastIndexOf(base[i])||latest.indexOf(base[i])!==latest.lastIndexOf(base[i]))throw Error("STALE_NOTE")
  latest[i]=draft[i]
 }
 return latest.join("")
}
// Express changes in offsets of the unchanged editor document. Remove the
// common prefix/suffix of each changed run without splitting a UTF-16 pair.
function readingChanges(before,after){
 const edits=[]
 if(before===after)return edits
 function trim(a,b,start){
  let i=0,tail=0
  while(i<a.length&&i<b.length&&a[i]===b[i])i++
  if(i&&/[\ud800-\udbff]/.test(a[i-1]))i--
  while(tail<a.length-i&&tail<b.length-i&&a[a.length-1-tail]===b[b.length-1-tail])tail++
  if(tail&&/[\udc00-\udfff]/.test(a[a.length-tail]))tail--
  if(i+tail!==a.length||i+tail!==b.length)edits.push({from:start+i,to:start+a.length-tail,text:b.slice(i,b.length-tail)})
 }
 const lines=s=>s.match(/[^\n]*\n|[^\n]+$/g)||[]
 const a=lines(before),b=lines(after)
 let start=0,end=a.length,stop=b.length,offset=0
 while(start<end&&start<stop&&a[start]===b[start])offset+=a[start++].length
 while(end>start&&stop>start&&a[end-1]===b[stop-1]){end--;stop--}
 const run=(lo,hi,x,y)=>{
  if(hi-lo===y-x){
   for(let i=lo;i<hi;i++){
    const other=b[x+i-lo]
    if(a[i]!==other)trim(a[i],other,offset)
    offset+=a[i].length
   }
  }else{
   const old=a.slice(lo,hi).join("")
   trim(old,b.slice(x,y).join(""),offset)
   offset+=old.length
  }
 }
 // Only the changed region is compared. Bound the work for pasted essays.
 if(end===stop||end===start||stop===start||(end-start)*(stop-start)>65536)run(start,end,start,stop)
 else{
  const width=stop-start+1
  const table=new Uint32Array((end-start+1)*width)
  for(let i=end-1;i>=start;i--)for(let j=stop-1;j>=start;j--){
   const k=(i-start)*width+j-start
   table[k]=a[i]===b[j]?1+table[k+width+1]:Math.max(table[k+1],table[k+width])
  }
  let i=start,j=start,lo=i,x=j
  while(i<end&&j<stop){
   const k=(i-start)*width+j-start
   if(a[i]===b[j]){
    run(lo,i,x,j);offset+=a[i].length
    lo=++i;x=++j
   }else if(table[k+width]>table[k+1])i++
   else j++
  }
  run(lo,end,x,stop)
 }
 return edits
}
function applyDiskChanges(raw,edits){
 let offset=0,extra=0,last=0,out=""
 function diskOffset(n){
  while(offset<n){
   if(raw[offset+extra]==="\r"&&raw[offset+extra+1]==="\n")extra++
   offset++
  }
  return offset+extra
 }
 for(const e of edits){
  const from=diskOffset(e.from),to=diskOffset(e.to)
  let text=e.text
  if(text.includes("\n")){
   const prev=from?raw.lastIndexOf("\n",from-1):-1
   const near=prev>=0?prev:raw.indexOf("\n",from)
   if(near>0&&raw[near-1]==="\r")text=text.replace(/\n/g,"\r\n")
  }
  out+=raw.slice(last,from)+text
  last=to
 }
 return out+raw.slice(last)
}
async function writeChecked(p,snapshot,edited,rebuild){
 const {note,q,file}=snapshot,{workspace,vault}=p.app
 function verifyFile(){
  const rec=p.raw.get(note.path)
  if(p.dead||p.studyVisible===false||file.path!==note.path||vault.getAbstractFileByPath(note.path)!==file||
     rec?.failed||rec?.list.pending||!p.idx.get(note.path)?.def||
     p.s.reviewNotes?.[note.path]?.id!==snapshot.identity||!sameOutline(snapshot.rules,matchingRules(p.s.options)))throw Error("STALE_NOTE")
 }
 function changes(value){
  verifyFile()
  const before=revision(value)
  if(rebuild)edited=rebuild(before)
  else if(before!==note.rev||q&&!p.valid(q))throw Error("STALE_NOTE")
  const edits=readingChanges(before,edited)
  const raw=applyDiskChanges(value,edits)
  if(revision(raw)!==edited)throw Error("STALE_NOTE")
  return {edits,raw}
 }
 verifyFile()
 const openEditors=()=>(workspace.getLeavesOfType?.("markdown")||[]).map(leaf=>leaf.view)
  .filter(v=>v.file===file&&v.getMode?.()==="source"&&v.editor?.getValue).map(v=>v.editor)
 const editors=openEditors()
 if(editors.length){
  const editor=editors[0],before=editor.getValue()
  if(editors.some(e=>revision(e.getValue())!==revision(before)))throw Error("STALE_NOTE")
  const {edits}=changes(before)
  const ranges=edits.map(({from,to,text})=>({from:editor.offsetToPos(from),to:editor.offsetToPos(to),text}))
  if(ranges.length===1)editor.replaceRange(ranges[0].text,ranges[0].from,ranges[0].to)
  else if(ranges.length){
   // Commit every piece together, including a single Undo for all of them.
   if(!editor.transaction)throw Error("STALE_NOTE")
   editor.transaction({changes:ranges})
  }
 }else{
  await vault.process(file,current=>{
   if(openEditors().length)throw Error("STALE_NOTE")
   return changes(current).raw
  })
 }
 return edited
}
function parsedEdit(p,file,text){
 const s={options:p.s.options,groups:p.s.groups,folders:p.s.folders,documents:p.s.documents,marks:{},skip:{},sections:{...p.s.sections}}
 return analyse(file,headers(text,null,p.s.options),s,new Map())
}
async function saveQuestionEdit(p,snapshot,values){
 const {file,note,anchor}=snapshot
 return writeChecked(p,snapshot,null,current=>{
  const before=parsedEdit(p,file,current)
  const q=findEditedQuestion(before,anchor,current===note.rev)
  const original=writingParts(before,q)
  const merged={}
  for(const name of ["answer","remark"])if(values[name]!==undefined)
   merged[name]=mergeReadingText(snapshot.values[name],values[name],original[name]?.value||"")
  const edited=renderQuestionEdit(before,q,merged,p.guideLang)
  const after=parsedEdit(p,file,edited)
  if(!sameOutline(questionOutline(after),questionOutline(before)))throw Error("CHANGED_QUESTIONS")
  const row=after.entries.find(row=>row.base===q.base&&row.line===q.line)
  if(!row)throw Error("STALE_NOTE")
  const parts=writingParts(after,row)
  for(const name of ["answer","remark"]){
   const expected=merged[name]??original[name]?.value??""
   if((parts[name]?.value||"").trim()!==expected.trim())throw Error("CHANGED_QUESTIONS")
  }
  return edited
 })
}
function questionTemplate(p,q){
 const {levels,prefixes}=matchingRules(p.s.options)
 if(q?.level&&levels.includes(q.level))return "#".repeat(q.level)+" "
 const prefix=q&&marker(q.title,prefixes)
 if(prefix)return (q.level?"#".repeat(q.level)+" ":"")+prefix+" "
 const level=levels.includes(3)?3:levels[0]
 if(level)return "#".repeat(level)+" "
 if(prefixes.length)return prefixes[0]+" "
 throw Error("NO_RULES")
}
async function insertQuestion(p,snapshot,question,answer){
 const {note,q,file}=snapshot,lines=note.rev.split("\n")
 question=question.trim();answer=revision(answer).trim()
 if(!question||/[\n\r]/.test(question))throw Error("EMPTY_PROMPT")
 const template=questionTemplate(p,q)
 const limit=q?.level||template.match(/^#+/)?.[0].length||3
 const insertion=q?note.entries.find(r=>r.line>q.line&&(r.base||r.level&&r.level<=limit))?.line??lines.length:lines.length
 // The entire visible title belongs to the writer. Insert only the new lines.
 const title=template+question,block=[title]
 if(answer)block.push("",answer)
 if(lines[insertion-1]?.trim())block.unshift("")
 if(insertion<lines.length&&lines[insertion]?.trim()||insertion===lines.length&&note.rev.endsWith("\n"))block.push("")
 if(!note.rev.trim())lines.length=0
 lines.splice(Math.min(insertion,lines.length),0,...block)
 const edited=lines.join("\n")
 const before=parsedEdit(p,file,note.rev).entries.filter(x=>x.base)
 const parsed=parsedEdit(p,file,edited),rows=parsed.entries.filter(x=>x.base)
 const index=before.filter(x=>x.line<insertion).length,fresh=rows[index]
 if(rows.length!==before.length+1||!fresh||fresh.conflict||fresh.excluded||
    parsed.rev.split("\n")[fresh.line]!==title||writingParts(parsed,fresh).answer.value.trim()!==answer)throw Error("INVALID_INSERT")
 const remaining=rows.filter((_,i)=>i!==index)
 if(before.some((row,i)=>row.base!==remaining[i].base||!row.conflict&&remaining[i].conflict))throw Error("INVALID_INSERT")
 await writeChecked(p,snapshot,edited)
 return edited
}

// Former releases removed a leading number and trailing page references.
// Upgrade a record once only, and only when it identifies a single live question.
function upgradeTitleKeys(s,note,list){
 if(!s.oldTitlePaths?.[note.path]||list.pending)return
 const former=new Map()
 for(const q of note.entries){
  if(!q.base)continue
  const [path,type,scope,,format]=JSON.parse(q.base)
  const parents=scope.map(([n,title])=>[n,n===3?canon(title):title])
  const key=JSON.stringify([path,type,parents,canon(q.title,q.level?"":format),format])
  if(!former.has(key))former.set(key,[])
  former.get(key).push(q.base)
 }
 for(const [key,candidates] of former){
  if(candidates.length===1&&key===candidates[0])continue
  for(const field of ["marks","skip"])for(const records of [s[field],s.pendingRules?.removed?.[field]]){
   if(!records||!Object.hasOwn(records,key))continue
   if(candidates.length===1&&!Object.hasOwn(records,candidates[0]))records[candidates[0]]=records[key]
   else (s.unmatched??=[]).push([field,key,records[key]])
   delete records[key]
  }
 }
 delete s.oldTitlePaths[note.path]
 if(!Object.keys(s.oldTitlePaths).length)delete s.oldTitlePaths
 note.dirty=true
}

function newQuestionSnapshot(p,path){
 const file=p.app.vault.getAbstractFileByPath(path),rec=p.raw.get(path)
 if(file?.extension!=="md"||!rec||rec.failed||rec.list.pending||rec.list.rev==null)return
 const note=p.idx.get(path)
 if(!note?.def||note.blocked||note.rev!==rec.list.rev)return
 return {file,note,identity:p.s.reviewNotes?.[path]?.id,rules:matchingRules(p.s.options)}
}

module.exports={applyDiskChanges,insertQuestion,makeEditSnapshot,newQuestionSnapshot,parsedEdit,readingChanges,saveQuestionEdit,upgradeTitleKeys};
