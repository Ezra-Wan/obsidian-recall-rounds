'use strict';
// Group commands, membership changes and file menus.
const {compact,groupIds}=require('./groups')
const {guideCommands,localText,setGuidePref}=require('./language')
const {splitList}=require('./parser')
const {editingLabel,openWriteDialog}=require('./reading')

module.exports={
 registerGroups(){
  if(!this.addCommand)return
  for(const {id,name,en,keys,run} of guideCommands){
   const command={id,name:name+" / "+en}
   if(["quick-group","new-group","manage-groups"].includes(id)){
    command.checkCallback=checking=>{
     if(this.dead||this.studyVisible===false)return false
     if(!checking)run(this)
     return true
    }
   }else command.callback=()=>run(this)
   if(keys)command.hotkeys=keys.map(k=>({...k,modifiers:[...k.modifiers]}))
   this.addCommand(command)
  }
  this.addCommand({id:"new-review-question",name:editingLabel(this,"new"),checkCallback:checking=>{
   const file=this.app.workspace.getActiveFile?.()
   if(!file||file.extension!=="md"||this.dead||!this.idx.get(file.path)?.def)return false
   if(!checking){
    if(this.studyVisible===false)this.toggleStudyView()
    openWriteDialog(this,"new",null,file.path)
   }
   return true
  }})
  this.groupCommands=new Map()
  this.refreshCommands()
 },
 refreshCommands(){
  if(!this.groupCommands)return
  for(const [id,name] of this.groupCommands){
   if(this.s.decks.some(g=>g.id===id&&g.name===name))continue
   this.removeCommand("toggle-group-"+id)
   this.groupCommands.delete(id)
  }
  for(const {id,name} of this.s.decks){
   if(this.groupCommands.has(id))continue
   this.groupCommands.set(id,name)
   this.addCommand({id:"toggle-group-"+id,name:localText(this)("将当前章加入或移出「"+name+"」","Toggle this note in "+name),checkCallback:checking=>{
    if(this.dead||this.studyVisible===false)return false
    const c=this.activeItem()
    if(!c)return false
    if(!checking)this.toggleFile(c.path,id)
    return true
   }})
  }
 },
 toggleFile(path,id){
  const c=this.idx.get(path)
  if(!c?.qs.length||c.blocked||!this.s.decks.some(g=>g.id===id))return
  const ids=new Set(c.members)
  if(ids.has(id))ids.delete(id);else ids.add(id)
  this.assign(path,false,compact([...ids]))
 },
 commitGroup(deck,name,notes,selected){
  if(!deck){
   deck={id:this.s.nextDeck++,name}
   this.s.decks.push(deck)
   this.revealGroup=deck.id
   this.chosenDeck=deck.id
   setGuidePref(this,"selected-deck",deck.id)
  }else deck.name=name
  for(const note of notes){
   const c=this.idx.get(note.path)
   if(!c||c.blocked||c.members.includes(deck.id)===selected.has(c.path))continue
   const ids=new Set(c.members)
   if(selected.has(c.path))ids.add(deck.id);else ids.delete(deck.id)
   this.s.groups[c.path]=compact([...ids])
  }
  this.refreshCommands()
  this.save(true)
 },
 // Marks belong to a note, not a deck. Include inactive formats and old
 // imports, but never infer ownership from a title or a path prefix.
 groupProgress(id){
  const paths=new Map(),ignored=splitList(this.s.options.omitFiles).map(s=>s.toLowerCase())
  const belongs=key=>{
   if(typeof key!=="string")return false
   let tuple
   try{
    tuple=JSON.parse(key.replace(/^~/,""))
    if(key.startsWith("~")&&tuple.length===2)tuple=JSON.parse(tuple[0])
   }catch{return false}
   if(!Array.isArray(tuple)||typeof tuple[0]!=="string")return false
   const ordinal=tuple.length===3&&Number.isInteger(tuple[2])
   if(!ordinal&&!(tuple[1]==="q"&&(tuple.length===4||tuple.length===5)))return false
   const [path]=tuple
   if(!paths.has(path)){
    const note=this.idx.get(path)
    // A disabled heading level can remove the note from the question index.
    const parts=path.split("/"),name=parts.pop().toLowerCase()
    const known=(this.raw.has(path)||this.s.groups[path]!=null)&&!ignored.some(x=>name.includes(x))
    const ids=note?.members??(known?groupIds(this.s.groups[path]??this.folderGroups(parts.join("/"))):[])
    paths.set(path,ids.length===1&&ids[0]===id)
   }
   return paths.get(path)
  }
  const pending=this.s.pendingRules?.removed?.marks||{}
  const keys=[...new Set([...Object.keys(this.s.marks),...Object.keys(pending)])].filter(belongs)
  const unmatched=new Set()
  if(Array.isArray(this.s.unmatched))this.s.unmatched.forEach((row,i)=>{
   if(row?.[0]==="marks"&&belongs(row[1]))unmatched.add(i)
  })
  return {keys,unmatched}
 },
 deleteGroup(id,clear=false,version=this.version){
  const write=this.queue.then(async()=>{
   if(this.dead||this.version!==version||!this.s.decks.some(g=>g.id===id))throw Error("Review group changed")
   const draft=JSON.parse(JSON.stringify(this.s))
   if(clear){
    const {keys,unmatched}=this.groupProgress(id)
    for(const key of keys){
     delete draft.marks[key]
     if(draft.pendingTitleSync&&Object.hasOwn(draft.pendingTitleSync.marks,key)){
      delete draft.pendingTitleSync.marks[key]
      draft.pendingTitleSync.count=Object.keys(draft.pendingTitleSync.marks).length
     }
     if(draft.pendingRules)delete draft.pendingRules.removed.marks[key]
    }
    if(unmatched.size)draft.unmatched=draft.unmatched.filter((r,i)=>!unmatched.has(i))
   }
   draft.decks=draft.decks.filter(g=>g.id!==id)
   for(const map of [draft.groups,draft.folders]){
    for(const [key,value] of Object.entries(map)){
     const ids=groupIds(value)
     if(ids.includes(id))map[key]=compact(ids.filter(g=>g!==id))
    }
   }
   if(draft.options.autoGroup===id)draft.options.autoGroup=0
   // Publish only after the write succeeds. Don't overwrite an intervening edit.
   await this.saveData(draft)
   if(this.dead)return
   if(this.version!==version){
    this.persist()
    throw Error("Review group changed")
   }
   this.error=false
   for(const key of ["decks","groups","folders","marks","unmatched","pendingRules","pendingTitleSync"])if(key in draft)this.s[key]=draft[key]
   this.s.options.autoGroup=draft.options.autoGroup
   if(this.chosenDeck===id){
    this.chosenDeck=this.s.decks[0]?.id??null
    setGuidePref(this,"selected-deck",this.chosenDeck)
   }
   this.refreshCommands()
   this.reindex()
   if(this.ruleBanner&&this.s.pendingRules)this.showRuleBanner()
  })
  this.queue=write.catch(()=>{})
  return write
 },
 folderGroups(path){
  const parts=path.split("/").filter(Boolean)
  while(true){
   const v=this.s.folders[parts.join("/")+"/"]
   if(v!=null)return groupIds(v)
   if(!parts.length)return groupIds(this.s.options.autoGroup)
   parts.pop()
  }
 },
 folderNotes(path){
  const prefix=path&&path!=="/"?path.replace(/\/$/,"")+"/":""
  return this.items.filter(c=>!c.blocked&&c.path.startsWith(prefix))
 },
 changeFolder(path,id){
  if(this.dead||this.studyVisible===false||!this.s.decks.some(g=>g.id===id))return
  const notes=this.folderNotes(path),remove=notes.every(c=>c.members.includes(id))
  if(!notes.length)return
  for(const note of notes){
   const members=new Set(note.members)
   if(remove)members.delete(id);else members.add(id)
   this.s.groups[note.path]=compact([...members])
  }
  this.save(true)
 },
 fileMenu(item,file){
  const t=localText(this),folder=file.extension!=="md",path=file.path
  const c=this.idx.get(path),notes=folder?this.folderNotes(path):[c]
  if(!folder&&(!c?.qs.length||c.blocked)||!notes.length)return
  item.setTitle(folder?t("现有笔记的背诵分组","Group existing notes"):t("背诵分组","Review groups")).setIcon("book-open-check")
  const sub=item.setSubmenu?.()
  if(!sub){item.onClick(()=>this.showGroup("pick",null,folder?null:c));return}
  for(const deck of this.s.decks){
   const on=notes.every(n=>n.members.includes(deck.id))
   sub.addItem(it=>{
    it.setTitle(deck.name).onClick(()=>folder?this.changeFolder(path,deck.id):this.toggleFile(path,deck.id))
    it.setChecked?.(on)
   })
  }
  if(folder)return
  if(c.def){
   sub.addSeparator?.()
   this.addChoices(sub,this.documentChoices(c))
   sub.addItem(it=>it.setTitle(t("移出所有背诵组","Remove from all review groups")).onClick(()=>this.assign(path,false,0)))
  }
  sub.addItem(it=>it.setTitle(t("新建背诵组","New review group")).setIcon("plus").onClick(()=>this.editGroup(null,c)))
 },
}
