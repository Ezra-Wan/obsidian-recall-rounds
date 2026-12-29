'use strict';
const {el,getField,keyboardButton,preferenceRow}=require('./elements')
const {colors,defaults}=require('./groups')
const {choiceKeys,hotkeySettings,languagePicker}=require('./keys')
const {indexPendingMessage,localText}=require('./language')
const {checkmarkLook,lookDefaults,roundNames,styleChecks}=require('./marks')
const {Notice,setIcon}=require('obsidian')
const {matchingRules,splitList}=require('./parser')
const {nextRound}=require('./review')
const {titleGroups}=require('./title-sync')

function titleSyncControl(root,p,t,change){
 const name=t("相同题同步打卡记录","Sync reviews for matching titles")
 const row=el(root,"xr-pref-row sv-pref-line sv-pref-switch xr-sync-line")
 const label=el(row,"xr-pref-label sv-pref-name",name,"span")
 const info=keyboardButton(label,"xr-sync-info","",()=>{if(pinned)close();else{pinned=true;show()}})
 info.setAttribute("aria-label",t("查看同步风险和影响题数","Show sync risks and question count"))
 if(setIcon)setIcon(info,"info");else info.textContent="ⓘ"
 const tip=el(row,"xr-sync-tip");tip.setAttribute("role","tooltip");tip.hidden=true
 el(tip,"",t("注意，启用后，同名题将按最低打卡次数同步，不区分答案。",
  "When enabled, questions with the same title use the lowest review count, even if their answers differ."))
 const count=el(tip,"xr-sync-count")
 const refresh=()=>{
  if(tip.hidden)return
  const {affected,incomplete}=titleGroups(p)
  count.textContent=incomplete?t("题目统计中…","Counting questions…"):
    t("共影响 "+affected+" 道题。",affected+" questions affected.")
  info.setAttribute("aria-description",tip.textContent)
 }
 let pinned=false
 function show(){
  tip.hidden=false
  info.setAttribute("aria-expanded","true")
  refresh()
  p.refreshSyncNotice=refresh
 }
 function close(){
  pinned=false;tip.hidden=true;info.setAttribute("aria-expanded","false")
  if(p.refreshSyncNotice===refresh)p.refreshSyncNotice=null
 }
 close()
 info.onpointerenter=e=>{if(e.pointerType!=="touch")show()}
 info.onpointerleave=()=>{if(!pinned&&root.ownerDocument.activeElement!==info)close()}
 info.onfocus=show
 info.onblur=close
 info.onkeydown=e=>{if(e.key==="Escape"&&!tip.hidden){e.preventDefault();e.stopPropagation();close()}}
 const control=el(row,"xr-pref-control sv-pref-control")
 const toggle=keyboardButton(control,"checkbox-container xr-sync-switch","",()=>{set(!on);change()})
 toggle.setAttribute("role","switch");toggle.setAttribute("aria-label",name)
 let on=false
 function set(value){
  on=!!value
  toggle.setAttribute("aria-checked",String(on))
  toggle.classList.toggle("is-enabled",on)
 }
 return {set,read:()=>on,close}
}

const preferenceSections=[]
function preferenceHeader(root,title,resetClass,reset,translate){
 const head=el(root,"xr-pref-head sv-group-head")
 el(head,"",title,"h3")
 const button=keyboardButton(head,"xr-pref-reset sv-text-button "+resetClass,translate("恢复默认","Reset"),reset)
 button.setAttribute("aria-label",title+" · "+button.textContent)
 return head
}
preferenceSections.push({
 order:10,css:"xr-match-prefs",
 build(root,p,t,validate,saved,form){
  const win=root.ownerDocument.defaultView
  const initial=matchingRules(p.s.options)
  let draft=initial,timer,pending=false,approvalVersion
  const changed=()=>JSON.stringify(initial)!==JSON.stringify(draft)
  const valid=()=>!pending&&(warning.hidden||confirm.checked)
  const head=preferenceHeader(root,t("题目识别","Question matching"),"xr-match-reset",()=>load(matchingRules()),t)
  if(p.s.pendingRules){
   const review=keyboardButton(root,"xr-pending-hint",t("上一次规则更改尚未确认，点击查看","Review your previous change before editing the rules again"),()=>{
    p.settingsTab.keepDraft=true
    p.app.setting.close()
    if(!p.studyVisible)p.toggleStudyView()
    p.showRuleBanner()
   })
   root.querySelector(".xr-match-reset").disabled=true
   review.title=t("返回笔记，选择保留或恢复","Return to your notes to keep or restore the rules")
  }
  const heading=t("标题级别","Heading levels"),line=t("行首前缀","Line prefixes")
  const levels=preferenceRow(root,heading)
  levels.classList.add("xr-levels")
  levels.setAttribute("role","group")
  levels.setAttribute("aria-label",heading)
  const buttons=[1,2,3,4,5,6].map(n=>{
   const b=keyboardButton(levels,"xr-choice xr-level","H"+n,()=>{
    b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true"))
    update()
   })
   b.dataset.level=String(n)
   b.title=t(n+" 级标题","Heading "+n)+" · "+"#".repeat(n)
   b.setAttribute("aria-label",b.title)
   return b
  })
  const pause=t("停用","Off")
  const offLevels=keyboardButton(levels,"xr-choice xr-off-levels",pause,()=>{
   for(const b of buttons)b.setAttribute("aria-pressed","false")
   update()
  })
  offLevels.setAttribute("aria-label",t("停用标题识别","Disable heading matching"))
  const field=preferenceRow(root,line)
  field.classList.add("xr-prefix-control")
  const prefixes=el(field,"xr-prefixes",null,"input")
  const prefixInput=el(field,"xr-prefix-input")
  prefixInput.appendChild(prefixes)
  const offPrefixes=keyboardButton(prefixInput,"xr-choice xr-off-prefixes",pause,()=>{prefixes.value="";update()})
  offPrefixes.setAttribute("aria-label",t("停用前缀识别","Disable prefix matching"))
  if(p.s.pendingRules){
   offLevels.disabled=offPrefixes.disabled=true
   prefixes.disabled=true
   for(const button of buttons)button.disabled=true
  }
  prefixes.type="text"
  prefixes.spellcheck=false
  prefixes.setAttribute("aria-label",line)
  prefixes.placeholder=t("例  Q：, Q:, 问：","e.g. Q:, Q：, Question:")
  const hint=t("用逗号分隔，留空关闭前缀匹配","Comma-separated. Leave blank to disable.")
  el(field,"xr-match-hint sv-pref-help",hint,"span")
  prefixes.title=hint
  const count=el(head,"xr-match-count sv-pref-total",null,"span")
  head.insertBefore(count,head.querySelector(".xr-pref-reset"))
  count.setAttribute("aria-live","polite")
  const warning=el(root,"xr-match-warning",null,"label")
  const confirm=el(warning,"xr-conflict-confirm",null,"input")
  confirm.type="checkbox"
  const detail=el(warning,"",null,"span")
  warning.hidden=true
  confirm.onchange=validate
  function preview(){
   win.clearTimeout(timer)
   pending=false
   const empty=!draft.levels.length&&!draft.prefixes.length
   offLevels.setAttribute("aria-pressed",String(!draft.levels.length))
   offPrefixes.setAttribute("aria-pressed",String(!draft.prefixes.length))
   warning.hidden=true
   if(empty)count.textContent=t("已停用 · 0 题","Disabled · 0 questions")
   else{
    const {total,conflicts,newConflicts}=p.previewMatching(draft,form.scope())
    count.textContent=t(total+" 题",total+" to review")+(conflicts?t(" · 重复 "+conflicts," · "+conflicts+" duplicates"):"")
    if(newConflicts){
     if(approvalVersion!==p.version)confirm.checked=false
     approvalVersion=p.version
     warning.hidden=false
     detail.textContent=t("有 "+newConflicts+" 道题会重名。我已了解，重名期间会暂停打卡，原有记录仍会保留。",
      newConflicts+" questions will conflict. I understand that duplicate questions will pause while their existing reviews are retained.")
    }
   }
   validate()
  }
  function update(delay=false){
   draft=matchingRules({levels:buttons.filter(b=>b.getAttribute("aria-pressed")==="true").map(b=>Number(b.dataset.level)),prefixes:splitList(prefixes.value)})
   confirm.checked=false
   win.clearTimeout(timer)
   if(!delay)return preview()
   warning.hidden=true
   pending=true
   count.textContent="…"
   validate()
   timer=win.setTimeout(preview,135)
  }
  function load(rules){
   for(const b of buttons)b.setAttribute("aria-pressed",String(rules.levels.includes(Number(b.dataset.level))))
   prefixes.value=rules.prefixes.join(", ")
   update()
  }
  form.refreshScope=()=>update(true)
  prefixes.oninput=()=>update(true)
  if(saved){
   load(saved.rules)
   prefixes.value=saved.text
   if(!warning.hidden&&saved.approved===p.version)confirm.checked=true
  }else load(initial)
  return {snapshot:()=>({rules:draft,text:prefixes.value,approved:confirm.checked?approvalVersion:null}),
   valid,check:preview,changed,reindex:true,apply:patch=>{patch.matching=draft},dispose:()=>win.clearTimeout(timer)}
 }
})
preferenceSections.push({
 order:20,css:"xr-look-prefs",
 build(root,p,t,validate,saved){
  const original=checkmarkLook(p.s.options.appearance)
  let draft=checkmarkLook(saved?.draft||original),round=saved?.round??3
  const head=preferenceHeader(root,t("打卡外观","Checkmarks"),"xr-look-reset",()=>{
   draft=checkmarkLook(lookDefaults)
   render()
  },t)
  const example=el(head,"xr-appearance-sample")
  head.insertBefore(example,head.querySelector(".xr-pref-reset"))
  example.setAttribute("role","group")
  example.setAttribute("aria-label",t("打卡外观示例","Checkmark sample"))
  const sample=el(example,"xr-ctrl",null,"span")
  const track=el(example,"xr-track",null,"span")
  track.setAttribute("aria-hidden","true")
  const ticks=colors.map((color,i)=>{
   const tick=keyboardButton(sample,"xr-btn","",()=>{round=nextRound(round,i+1);render()})
   tick.setAttribute("aria-label",t("预览第 "+(i+1)+" 遍","Preview pass "+(i+1)))
   tick.style.setProperty("--xr-color",color)
   const fill=el(track,"xr-fill",null,"span")
   fill.style.width=[90,60,30][i]+"%";fill.style.background=color
   return tick
  })
  const slideRow=preferenceRow(root,t("大小","Size"))
  const slider=el(slideRow,"xr-size",null,"input")
  slider.type="range";slider.min="8";slider.max="24";slider.step="0.5"
  slider.setAttribute("aria-label",t("对勾大小","Checkmark size"))
  const amount=el(slideRow,"xr-size-value",null,"output")
  slider.oninput=()=>{draft.size=Number(slider.value);render()}
  const shapes=preferenceRow(root,t("样式","Style"))
  shapes.classList.add("xr-shapes","sv-pref-choices")
  shapes.setAttribute("role","group")
  shapes.setAttribute("aria-label",t("打卡样式","Checkmark style"))
  choiceKeys(shapes)
  const shapeButtons=[["square",t("方形","Square")],["circle",t("圆形","Circle")],["tick",t("仅对勾","Tick only")]].map(([shape,label])=>{
   const control=keyboardButton(shapes,"xr-choice xr-shape",label,()=>{draft.shape=shape;render()})
   control.dataset.shape=shape
   return control
  })
  const swatches=preferenceRow(root,t("各遍颜色","Pass colors"))
  swatches.classList.add("xr-swatches")
  const fields=roundNames.map((name,i)=>{
   const label=el(swatches,"xr-swatch",null,"label")
   const text=t(["首遍","二遍","三遍"][i],"Pass "+(i+1))
   const input=el(label,"xr-color",null,"input")
   input.type="color";input.dataset.round=String(i+1);input.setAttribute("aria-label",text)
   el(label,"",text,"span")
   input.oninput=input.onchange=()=>{draft.colors[i]=input.value;render()}
   return input
  })
  function render(){
   slider.value=String(draft.size)
   amount.textContent=draft.size+" px"
   slider.setAttribute("aria-valuetext",amount.textContent)
   styleChecks(sample,draft);styleChecks(track,draft)
   const computed=root.ownerDocument.defaultView.getComputedStyle(sample)
   const fallback=root.closest(".theme-light")?["#00885c","#bb6800","#c01969"]:["#26e394","#ffce25","#ff60a6"]
   for(const [i,tick] of ticks.entries()){
    tick.setAttribute("aria-pressed",String(round>i))
    const color=computed.getPropertyValue("--xr-"+roundNames[i]).trim()
    const hex=draft.colors[i]||(/^#[0-9a-f]{6}$/i.test(color)?color:fallback[i])
    if(fields[i].value!==hex)fields[i].value=hex
    fields[i].title=hex.toUpperCase()
   }
   for(const button of shapeButtons)button.setAttribute("aria-pressed",String(draft.shape===button.dataset.shape))
   validate()
  }
  render()
  return {snapshot:()=>({draft,round}),valid:()=>true,changed:()=>JSON.stringify(original)!==JSON.stringify(draft),
   apply:patch=>{patch.appearance=checkmarkLook(draft)}}
 }
})

preferenceSections.push({
 order:5,css:"xr-scope-prefs",
 build(root,p,t,validate,saved,form){
  const initial=p.s.options
  preferenceHeader(root,t("背诵范围","Review scope"),"xr-scope-reset",()=>{
   load(defaults)
   form.refreshScope()
  },t)
  function text(title,cls,placeholder){
   const input=getField(preferenceRow(root,title),title,placeholder)
   input.classList.add(cls)
   return input
  }
  const sections=text(t("跳过小节","Skipped sections"),"xr-omit-sections",t("小节标题，用逗号分隔","Section headings, separated by commas"))
  const files=text(t("忽略文件","Ignored files"),"xr-omit-files",t("文件名关键词，用逗号分隔","Filename keywords, separated by commas"))
  const sync=titleSyncControl(root,p,t,()=>form.refreshScope())
  const values=()=>({syncByTitle:sync.read(),omitSections:sections.value.trim(),omitFiles:files.value.trim()})
  const changed=()=>Object.entries(values()).some(([key,value])=>initial[key]!==value)
  form.scope=values
  function load(options){
   sync.set(options.syncByTitle)
   sections.value=options.omitSections
   files.value=options.omitFiles
  }
  load(saved||initial)
  sections.oninput=files.oninput=()=>form.refreshScope()
  return {snapshot:()=>({...values(),omitSections:sections.value,omitFiles:files.value}),valid:()=>true,
   changed,dispose:sync.close,reindex:true,apply:patch=>Object.assign(patch,values())}
 }
})

// The Obsidian settings tab is the only owner of editable preferences.
// A temporary jump to Hotkeys or the example may hide the tab mid-edit.
// Each page keeps its draft while users move between native settings sections.
class Options{
 constructor(plugin,host,tab,look){this.p=plugin;this.containerEl=host;this.ownerTab=tab;this.look=look}
 detach(){
  for(const part of this.parts||[])part.dispose?.()
  this.parts=null
 }
 snapshot(){
  return this.parts?.map(part=>part.snapshot())
 }
 hide(){
  if(!this.parts)return
  this.pending=this.keepDraft&&this.parts.some(part=>part.changed())?this.snapshot():null
  this.keepDraft=false
  this.detach()
 }
 display(){
  const snapshot=this.snapshot()||this.pending
  this.pending=null
  this.keepDraft=false
  this.render(snapshot)
 }
 refreshSync(){
  const draft=this.snapshot()||this.pending
  if(!draft)return
  const scope=draft.find(x=>x&&Object.hasOwn(x,"syncByTitle"))
  if(scope)scope.syncByTitle=this.p.s.options.syncByTitle
  if(this.parts)this.render(draft)
 }
 refreshRules(){
  const draft=this.snapshot()||this.pending
  if(draft){
   // An external resolution must not reapply the superseded draft.
   const index=preferenceSections.filter(s=>s.css!=="xr-look-prefs").sort((a,b)=>a.order-b.order).findIndex(s=>s.css==="xr-match-prefs")
   draft[index]=null
   if(this.parts)this.render(draft)
  }
 }
 refreshLanguage(){
  if(!this.parts||this.busy||this.page.lang===this.p.guideLang)return
  this.render(this.snapshot())
 }
 render(snapshot){
  const p=this.p,root=this.containerEl,t=localText(p)
  const top=root.scrollTop
  this.detach()
  root.replaceChildren()
  const page=this.page=el(root,"xr-prefs xr-settings-page")
  page.lang=p.guideLang
  const body=el(page,"xr-pref-body")
  const footer=el(page,"xr-pref-foot")
  const message=el(footer,"xr-pref-message",null,"span")
  message.setAttribute("role","status")
  keyboardButton(footer,"xr-prefs-cancel",t("取消","Cancel"),()=>this.render())
  const save=keyboardButton(footer,"xr-prefs-save mod-cta",this.look?t("保存打卡外观","Save checkmarks"):t("保存","Save"),()=>this.submit())
  const parts=this.parts=[]
  const validate=()=>{
   const dirty=parts.some(part=>part.changed())
   footer.hidden=!dirty&&!this.busy
   save.disabled=!!this.busy||!dirty||parts.some(part=>!part.valid())
   page.inert=!!this.busy
   message.classList.remove("xr-pref-error")
   message.textContent=this.busy?t("正在保存…","Saving…"):t("未保存","Unsaved")
  }
  this.validate=validate
  this.saveButton=save
  this.message=message
  const form={}
  for(const section of [...preferenceSections].sort((a,b)=>a.order-b.order)){
   if((section.css==="xr-look-prefs")!==this.look)continue
   const host=el(body,"xr-pref-section sv-pref-section "+section.css,null,"section")
   parts.push(section.build(host,p,t,validate,snapshot?.[parts.length],form))
  }
  if(!this.look){
   const device=el(body,"xr-pref-section sv-pref-section xr-device-prefs",null,"section")
   const head=el(device,"sv-group-head")
   el(head,"",t("通用","General"),"h3")
   languagePicker(device,p,t)
   hotkeySettings(device,this,t)
  }
  validate()
  root.scrollTop=top
 }
 async submit(){
  if(this.busy||!this.parts)return
  for(const part of this.parts)part.check?.()
  this.validate()
  if(this.saveButton.disabled)return
  this.busy=true
  this.validate()
  try{
   const changes=this.parts.filter(part=>part.changed())
   const patch={}
   for(const part of changes)part.apply?.(patch)
   const review=!!patch.matching
   const startingSync=patch.syncByTitle&&!this.p.s.options.syncByTitle
   await this.p.savePreferences(patch,changes.some(part=>part.reindex),review?"start":null)
   this.busy=false
   this.pending=null
   if(review||startingSync){
    const settings=this.p.app.setting
    if(settings?.activeTab===this.ownerTab)settings.close()
    if(!this.p.studyVisible)this.p.toggleStudyView()
    if(review)this.p.showRuleBanner()
    this.p.showSyncBanner()
   }else if(this.parts)this.render()
  }catch(error){
   this.busy=false
   const failure=error?.code==="INDEX_PENDING"?indexPendingMessage(this.p):
    localText(this.p)("保存失败，请重试","Couldn’t save. Try again.")
   if(!this.parts){if(Notice)new Notice(failure);return}
   this.validate()
   this.message.textContent=failure
   this.message.classList.add("xr-pref-error")
  }
 }
}

module.exports={Options};
