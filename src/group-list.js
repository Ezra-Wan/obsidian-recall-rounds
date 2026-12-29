'use strict';
// Progress by group and the Recall half of Learn.
const {parsedEdit}=require('./edit')
const {el}=require('./elements')
const {studyDeferRefresh,studyGroupHead,studyGroupRow,studyListScroll}=require('./group-controls')
const {labelOf}=require('./groups')
const {localText,setGuidePref}=require('./language')
const {Menu,setIcon}=require('obsidian')
const {matchingRules,revision}=require('./parser')
const {recallReport}=require('./recall-check')
const {studyTools}=require('./study-area')

module.exports={
 inspectRecall(path,text,file){
  const t=localText(this),rules=matchingRules(this.s.options)
  const saved=file&&this.idx.get(path)
  const note=saved?.rev===revision(text)?saved:parsedEdit(this,{path},revision(text))
  const issues=[],summary=[]
  const settings={label:t("识别设置","Settings"),run:()=>this.studyArea?.settings("recall")}
  const issue=(row,reason)=>issues.push({line:row.line+1,reason})
  const list=note.qs.filter(q=>!this.skipped(q))
  const details=()=>({...recallReport(note),count:note.blocked?0:list.length,...(file?{grouped:!!note.def}:{})})
  const tags=[...rules.levels.map(n=>"H"+n),...rules.prefixes]
  let action
  if(!tags.length){
   summary.push(t("题目识别已停用","Question detection is off"))
   if(file)action=settings
  }else if(note.blocked){
   summary.push(t("文件名在忽略范围内","This file name is excluded"))
   if(file)action=settings
  }else{
   const excluded=note.entries.filter(q=>q.base&&q.excluded)
   const skipped=note.qs.length-list.length
   if(excluded.length){
    summary.push(t("跳过小节内 "+excluded.length+" 题",excluded.length+" in skipped sections"))
    issue(excluded[0],t("所在小节已跳过","Section skipped"))
   }
   if(skipped){
    summary.push(t("免背 "+skipped+" 题",skipped+" excluded"))
    issue(note.qs.find(q=>this.skipped(q)),t("已设为免背","Excluded from review"))
   }
   for(const q of list)if(q.conflict)issue(q,t("同一节有重名题，打卡暂停","Duplicate title in this section"))
   if(file&&note.qs.length){
    const names=this.s.decks.filter(d=>note.members.includes(d.id)).map(d=>d.name)
    if(names.length)summary.push(names.join("、"))
    const pending=!saved||this.raw.get(path)?.list.pending||saved.rev!==revision(text)
    action={label:pending?t("正在读取…","Reading…"):names.length?t("调整分组","Groups"):t("加入背诵组","Add to group"),disabled:!!pending,run:()=>{
     const current=this.idx.get(path)
     if(current?.rev===revision(text)&&!current.blocked)this.showGroup("pick",null,current)
    }}
   }else if(file)action=settings
   if(file&&!note.def&&note.qs.length)return {count:0,candidate:true,summary:[],issues:[],action,details}
   if(!list.length)summary.push(t("识别 ","Matches ")+tags.join(" / "))
  }
  return {count:note.blocked?0:list.length,issues,summary,action,details}
 },
 recallCoverage(){
  const deck=this.s.decks.find(d=>d.id===this.chosenDeck)||this.s.decks[0]
  const members=this.items.filter(c=>c.members.includes(deck?.id))
  const notes=this.favoritesOnly?members.map(c=>({...c,qs:c.qs.filter(q=>this.isFavorite(q)&&!this.skipped(q))})).filter(c=>c.qs.length):members
  const {n,rounds}=this.stats(notes)
  const t=localText(this)
  const text=rounds.map((k,i)=>t("第 "+(i+1)+" 遍","Pass "+(i+1))+" "+k+" / "+n).join(" · ")
  const names=new Set(),twins=new Set()
  for(const note of notes){
   const name=labelOf(note.path)
   if(names.has(name))twins.add(name)
   names.add(name)
  }
  const entries=notes.map(note=>{
   const s=this.stats([note])
   const title=labelOf(note.path)
   return {path:note.path,label:twins.has(title)?note.path:title,number:s.d+" / "+s.n}
  })
  return {title:this.favoritesOnly?t("收藏题","Favorites"):t("背诵进度","Review progress"),name:deck?.name||"",text,entries,
   actions:deck?[{label:t("管理背诵组","Manage group"),run:()=>this.editGroup(deck)}]:[]}
 },
 renderDock(){
  if(!this.dock||this.dead||!this.studyVisible)return
  const key=JSON.stringify([this.version,this.guideLang,!!this.error,this.s.decks.map(g=>[g.id,g.name])])
  if(this.dockKey===key||studyDeferRefresh(this.dock,()=>this.renderDock()))return
  this.dockKey=key
  const t=localText(this),container=this.dock
  this.showSyncBanner()
  const old=container.querySelector(".xr-study-panel")
  const top=old?.querySelector(".sv-group-list")?.scrollTop
  old?.remove()
  const block=el(container,"xr-study-panel")
  const ui=studyTools(block,setIcon)
  if(this.error)el(block,"xr-pref-error",t("进度未保存，请检查文件权限","Progress not saved. Check file permissions."))
  const caption=t("背诵组","Review groups"),favorite=t("收藏题","Favorites")
  studyGroupHead(ui,{
   labels:[caption,favorite],icons:["book-open","star"],caption,
   createTitle:t("新建背诵组","New review group"),create:()=>this.editGroup(),
   filtered:this.favoritesOnly,change:next=>{this.favoritesOnly=next;draw(list.scrollTop)}
  })
  const list=ui.el(block,"sv-group-list")
  const draw=top=>{
   list.replaceChildren()
   list.setAttribute("aria-label",this.favoritesOnly?favorite:caption)
   list.classList.toggle("sv-filtered",!!this.favoritesOnly)
   const buckets=new Map(this.s.decks.map(g=>[g.id,[]]))
   for(const note of this.items)for(const id of note.members)buckets.get(id)?.push(note)
   for(const deck of this.s.decks){
    const members=buckets.get(deck.id),{n,d,rounds}=this.stats(members)
    const stars=this.favoritesOnly?this.favoriteCount(members):0
    const edit=()=>this.showGroup("notes",deck)
    const inspect=()=>{
     this.chosenDeck=deck.id;setGuidePref(this,"selected-deck",deck.id)
     this.studyArea?.inspect?.("recall")
    }
    const {row,track}=studyGroupRow(list,{
     Menu,setIcon,group:deck,review:true,done:this.favoritesOnly?stars:d,total:n,edit,t,
     editIcon:this.studyArea?.groupEditIcon,remove:()=>this.showGroup("delete",deck),
     groups:()=>this.s.decks,rename:(current,name)=>{
      if(this.dead)return t("背诵组暂时无法保存。","Unable to save the review group.")
      // A title change must not reindex files or resynchronize checkmarks.
      current.name=deck.name=name;this.version++
      this.refreshCommands();this.persist()
     },
     editTitle:t("编辑背诵组","Edit review group"),
     details:{label:this.favoritesOnly?t("查看收藏分布","View favorites by note"):t("查看各遍进度","Review progress"),open:inspect},
     enabled:this.favoritesOnly?stars>0:n>0,quantity:this.favoritesOnly?stars:null,solid:this.favoritesOnly,
     metric:t("首遍背诵进度","First-pass progress"),empty:t("暂无题目","No questions"),
     goTitle:this.favoritesOnly?t("抽背收藏题","Review favorites"):t("随机抽背","Random review"),go:()=>this.randomReview(deck.id)
    })
    if(n&&!this.favoritesOnly){
     track.title+="　"+rounds.map((k,j)=>(this.guideLang==="zh"?"第 "+(j+1)+" 遍":"Pass "+(j+1))+" "+k+"/"+n).join("　")
     for(const j of [1,2])if(rounds[j]){
      const fill=ui.el(track,"sv-fill xr-layer-"+j,null,"span")
      fill.style.width=100*rounds[j]/n+"%"
     }
    }
    const missing=this.missingIn(deck.id)
    if(missing.length){
     const title=missing.length===1?labelOf(missing[0].path)+t(" · 找不到文件"," · File not found"):
      t(missing.length+" 篇笔记找不到文件",missing.length+" missing notes")
     ui.button(row,"sv-action xr-lost-row",title,()=>this.showGroup("missing",deck,null),"file-question")
    }
   }
   studyListScroll(list,top,this.revealGroup);this.revealGroup=null
  }
  draw(top)
 },
}
