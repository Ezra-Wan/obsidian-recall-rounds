'use strict';
// Recognize questions and reconcile progress from the previous index.
const {groupIds}=require('./groups')
const {findRemark,quizBoundary,quoteLine,remarkHeading}=require('./remark')

const splitList=s=>String(s||"").split(/[,，\n]/).map(x=>x.trim()).filter(Boolean)
const tidy=s=>String(s||"").replace(/<!--[\s\S]*?-->|<\/?[^>\n]+>/g,"")
 .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g,(_,a,b)=>b||a)
 .replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/\*\*|__|==|~~|`/g,"")
 .replace(/\s+/g," ").trim()
// Keep previously stored marks tied to the rules that created them.
const legacyMatching={levels:[3],prefixes:["Q："]}
const defaultPrefixes=["Q：","Q:"]
// Keep literal markers independent of regular-expression syntax and of UI order.
function matchingRules(options={}){
 const source=options?.matching??options??{}
 const levels=Array.isArray(source.levels)?source.levels:[3]
 const prefixes=Array.isArray(source.prefixes)?source.prefixes:defaultPrefixes
 return {
  levels:[...new Set(levels.filter(n=>Number.isInteger(n)&&n>=1&&n<=6))].sort((a,b)=>a-b),
  prefixes:[...new Set(prefixes.filter(p=>typeof p==="string"&&!/[\r\n]/.test(p)).map(p=>p.trim()).filter(Boolean))]
 }
}
function marker(title,prefixes){
 let best=""
 for(const p of prefixes)if(p.length>best.length&&title.startsWith(p))best=p
 return best&&title.slice(best.length).trim()?best:""
}
const cleanPrefix=s=>String(s||"").replace(/<\/?mark\b[^>]*>|==/gi,"").trim()
const canon=(s,prefix="Q：")=>{
 const title=tidy(s)
 const text=prefix&&title.startsWith(prefix)?title.slice(prefix.length).trim():title
 return text.replace(/^\d+、\s*/,"").replace(/\s*[（(]P\s*[\d\s、，,–—~.-]+[）)]\s*$/i,"").trim()||title
}
// One in-memory revision per document, exclusively to reject obsolete UI actions.
// Identity and persistent data never depend on the answer or a line number.
const revision=text=>text.includes("\r")?text.replace(/\r\n/g,"\n"):text
// A paired quiz block belongs to the choice exercise. Keep original line
// numbers, including when the metadata cache is not ready. No peer is needed.
function quizLineMask(text){
 if(!text.includes("<!--")&&!text.includes("%%")&&!/\[!note\]/i.test(text))return null
 const lines=text.split(/\r?\n/),ignore=new Uint8Array(lines.length)
 let yaml=false,fence="",comment="",first=-1,depth=0
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim().replace(/^(?:>\s*)+/,"")
  if(!i&&line==="---")yaml=true
  if(yaml){
   if(i>0&&(line==="---"||line==="..."))yaml=false
   ignore[i]=1;continue
  }
  if(fence){
   if(line.length>=fence.length&&line.split("").every(c=>c===fence[0]))fence=""
   ignore[i]=1;continue
  }
  if(comment){
   if(line.includes(comment)&&!quizBoundary.test(line))comment=""
   ignore[i]=1;continue
  }
  if(remarkHeading.test(lines[i])){
   while(i<lines.length&&quoteLine.test(lines[i]))ignore[i++]=1
   i--;continue
  }
  const code=/^(\x60{3,}|~{3,})/.exec(line)
  if(code){fence=code[1];ignore[i]=1;continue}
  const tag=quizBoundary.exec(line)
  if(!tag){
   const opening=line.startsWith("<!--")?"<!--":line.startsWith("%%")?"%%":""
   if(opening){
    const close=opening==="%%"?"%%":"-->"
    if(!line.includes(close,opening.length))comment=close
    ignore[i]=1
   }
   continue
  }
  ignore[i]=1
  if(!tag[1]){
   if(!depth)first=i
   depth++
  }else if(depth){
   depth--
   if(!depth)ignore.fill(1,first,i+1)
  }
 }
 // An incomplete opener cannot claim all following long-answer notes.
 return ignore
}
function headers(text,cache,options){
 const {prefixes}=matchingRules(options)
 const parsed=parseHeaders(text,cache,prefixes)
 const ignored=quizLineMask(text)
 const out=ignored?parsed.filter(h=>!ignored[h.position.start.line]):parsed
 // Reading view can render just one of two identical titles. Without a
 // source line, ambiguous labels must never acquire another row's checkbox.
 if(ignored&&out.length<parsed.length){
  out.quizLabels=new Set(parsed.filter(h=>ignored[h.position.start.line]).map(h=>h.level+" "+tidy(h.heading)))
 }
 if(/\[!note\]/i.test(text)){
  const lines=text.split(/\r?\n/)
  out.remarked=new Set(out.filter(h=>findRemark(lines,h.position.start.line)).map(h=>h.position.start.line))
 }
 out.rev=revision(text)
 out.prefixes=JSON.stringify(prefixes)
 // Retain only Markdown structure, so changed rules can rescan cached notes immediately.
 if(cache?.sections)out.structure={headings:cache.headings,sections:cache.sections.filter(b=>b.type==="paragraph")}
 return out
}
function rematch(list,options){
 if(list.rev==null||list.prefixes===JSON.stringify(matchingRules(options).prefixes))return list
 const next=headers(list.rev,list.structure,options)
 next.pending=list.pending
 return next
}
function parseHeaders(text,cache,prefixes){
 // Obsidian supplies the heading tree and paragraph boundaries. The standalone preview uses the fallback.
 if(cache?.sections){
  const out=[...(cache.headings||[])]
  if(prefixes.length){
   const lines=text.split(/\r?\n/)
   for(const block of cache.sections){
    if(block.type!=="paragraph")continue
    for(let i=block.position.start.line;i<=block.position.end.line;i++){
     const title=lines[i]?.trim()
     if(marker(cleanPrefix(title),prefixes))out.push({heading:title,level:0,position:{start:{line:i}}})
    }
   }
  }
  return out.sort((a,b)=>a.position.start.line-b.position.start.line)
 }
 const result=[];let fence="",yaml=false
 for(const [i,s] of text.split(/\r?\n/).entries()){
  if(!i&&/^\uFEFF?---\s*$/.test(s)){yaml=true;continue}
  if(yaml){if(/^(?:---|\.\.\.)\s*$/.test(s))yaml=false;continue}
  if(fence){if(s.trim().startsWith(fence)&&new Set(s.trim()).size===1)fence="";continue}
  const code=s.match(/^ {0,3}(`{3,}|~{3,})/)
  if(code){fence=code[1];continue}
  const m=s.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/)
  if(m)result.push({heading:m[2].replace(/\s+#+$/,""),level:m[1].length,position:{start:{line:i}}})
  else if(!/^ {4}|^\t/.test(s)&&marker(cleanPrefix(s),prefixes))result.push({heading:s.trim(),level:0,position:{start:{line:i}}})
 }
 return result
}
// Earlier versions used [path, title, ordinal] or [path, "q", scope, title].
// Neither identifies the question format. Import only against the original rules.
// Modern, legacy ordinal and wrapped conflict keys all carry the source path.
function mapRecordPath(key,remap){
 if(typeof key!=="string")return key
 try{
  const wrapped=key.startsWith("~")
  const tuple=JSON.parse(wrapped?key.slice(1):key)
  if(!Array.isArray(tuple)||typeof tuple[0]!=="string")return key
  const path=wrapped&&tuple.length===2?mapRecordPath(tuple[0],remap):remap(tuple[0])
  if(path===tuple[0])return key
  if(path===null)return null
  tuple[0]=path
  return (wrapped?"~":"")+JSON.stringify(tuple)
 }catch{return key}
}
function legacyByFile(s){
 const lookup=new Map()
 for(const field of ["marks","skip","sections"]){
  for(const key of Object.keys(s[field]||{})){
   if(!key.startsWith("[")||!/(?:[0-9]|")\]$/.test(key))continue
   let tuple
   try{tuple=JSON.parse(key)}catch{continue}
   if(!Array.isArray(tuple)||typeof tuple[0]!=="string")continue
   const ordinal=tuple.length===3&&Number.isInteger(tuple[2])
   const scoped=tuple.length===4&&tuple[1]==="q"&&field!=="sections"
   if(!ordinal&&!scoped)continue
   const [path,id]=tuple
   if(!lookup.has(path))lookup.set(path,new Map())
   const map=lookup.get(path),name=scoped?"v32:"+key:(field==="sections"?"s:":"q:")+id
   if(!map.has(name))map.set(name,[])
   map.get(name).push({key,field,n:ordinal?tuple[2]:1})
  }
 }
 return lookup
}
function analyse(file,list,s,old=legacyByFile(s)){
 const {path}=file,options=s.options
 const rules=matchingRules(options)
 // Migrate even currently disabled formats. Never infer an old format from a
 // question added later, or let the current preferences affect that decision.
 if(!list.pending&&old.has(path)&&options.matching!==legacyMatching){
  const prior={...s,options:{...options,matching:legacyMatching}}
  const imported=analyse(file,list,prior,old)
  if(prior.unmatched)s.unmatched=prior.unmatched
  const current=analyse(file,list,s,new Map())
  current.dirty||=imported.dirty
  return current
 }
 list=rematch(list,options)
 const parts=path.split("/"),fileName=parts.pop()
 let override=s.groups[path]
 while(override==null){
  const parent=parts.join("/")+"/"
  override=s.folders[parent]
  if(!parts.length)break
  parts.pop()
 }
 const blocked=splitList(options.omitFiles).some(x=>fileName.toLowerCase().includes(x.toLowerCase()))
 if(blocked)override=0
 const members=groupIds(override??options.autoGroup)
 const excluded=new Set(splitList(options.omitSections).map(tidy))
 const entries=[],parents=[],qs=[],manual=groupIds(override).length>0
 const byKey=new Map(),byName=new Map(),scopes=new Map(),bindings=new Map(),aliases=new Map()
 const append=(map,key,row)=>{
  if(!map.has(key))map.set(key,[])
  map.get(key).push(row)
 }
 let section=null,dirty=false
 for(const h of list){
  const title=tidy(h.heading),level=h.level
  if(!title)continue
  if(level)while(parents.length&&parents.at(-1).level>=level)parents.pop()
  const row={title,level,line:h.position.start.line,path,rev:list.rev}
  const ancestry=parents.map(p=>[p.level,p.title])
  if(level===1)section=null
  if(level===2){
   section=row
   row.sectionKey=JSON.stringify([path,"s",ancestry,title])
   append(scopes,row.sectionKey,row)
   append(byName,"s:"+title,row)
  }
  row.sectionKey=section?.sectionKey??null
  row.sectionLine=section?.line
  // Preserve the distinction between a source marker and inline code
  // before removing Markdown punctuation to build a canonical title.
  const prefix=cleanPrefix(h.heading).startsWith("`")?"":marker(title,rules.prefixes)
  if(rules.levels.includes(level)||prefix){
   // Bare lines and the question heading above them are peers, not parent and child.
   const last=parents.at(-1)
   const scope=!level&&(last?.level===3||last?.question&&last.level>=4)?ancestry.slice(0,-1):ancestry
   const storageScope=!level&&last?.level===3?ancestry.slice(0,-1):ancestry
   const id=prefix?title.slice(prefix.length).trim():title
   row.syncTitle=id
   row.hasRemark=!!list.remarked?.has(row.line)
   const group=JSON.stringify([path,"q",scope,id])
   // Separate persisted identities from the normalized titles used for conflicts.
   row.base=JSON.stringify([path,"q",storageScope,level?title:id,level||prefix])
   if(old.has(path))append(byName,"v32:"+JSON.stringify([path,"q",storageScope,canon(title)]),row)
   if(level===3)append(aliases,JSON.stringify([path,"q",scope,id]),row)
   append(bindings,row.base,row)
   append(byKey,group,row)
   append(byName,"q:"+id,row)
  }
  if(level)parents.push({level,title,question:!!row.base})
  entries.push(row)
 }
 function clear(field,key){
  if(!list.pending&&Object.hasOwn(s[field]||{},key)){delete s[field][key];dirty=true}
 }
 if(!list.pending)for(const [name,records] of old.get(path)||[]){
  const candidates=byName.get(name)||[]
  const safe=candidates.length===1&&records.every(r=>r.n===1)
  for(const {key,field} of records){
   const dst=field==="sections"?candidates[0]?.sectionKey:candidates[0]?.base
   if(safe&&!Object.hasOwn(s[field],dst)){
    s[field][dst]=s[field][key]
    if(field==="sections")(s.legacySections??={})[dst]=true
   }else if(!safe)(s.unmatched??=[]).push([field,key,s[field][key]])
   clear(field,key)
  }
 }
 // Validate before applying any visibility, mode, grouping or skip rules.
 // Saving a half-edited heading must never erase the old marks.
 // Without title sharing, pause indistinguishable prompts until the titles differ.
 for(const groups of [byKey,bindings,aliases])for(const twins of groups.values()){
  if(twins.length<2||options.syncByTitle&&twins.every(r=>r.syncTitle===twins[0].syncTitle))continue
  for(let i=0;i<twins.length;i++){
   twins[i].conflict=true
   twins[i].peer=twins[(i+1)%twins.length].line
  }
 }
 for(const [key,repeated] of scopes)if(repeated.length>1){
  // Two indistinguishable parent sections must never acquire each other's exemptions.
  clear("sections",key);clear("legacySections",key)
  for(const row of repeated)row.ambiguousSection=true
 }
 let omit=0
 const documentMode=s.documents?.[path]
 for(const row of entries){
  const {level,title}=row
  if(level){
   if(omit&&level<=omit)omit=0
   const include=documentMode===false||(level===2&&s.sections?.[row.sectionKey]===false)
   if(!omit&&excluded.has(title)&&!include)omit=level
  }
  row.excluded=!!omit
  if(!omit&&row.base){
   row.key=row.conflict?"~"+JSON.stringify([row.base,row.line]):row.base
   qs.push(row)
  }
 }
 return {id:path,path,entries,qs,def:members[0]||0,manual,members,blocked,rev:list.rev,quizLabels:list.quizLabels,dirty}
}

module.exports={analyse,canon,headers,legacyByFile,legacyMatching,mapRecordPath,marker,matchingRules,rematch,revision,splitList,tidy};
