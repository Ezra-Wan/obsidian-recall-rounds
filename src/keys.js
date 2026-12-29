'use strict';
const {el,keyboardButton,preferenceRow}=require('./elements')
const {guideBindings,guideCommands,setGuideMode}=require('./language')
const {adjacentChoice}=require('./study-area')

async function openHotkeyPane(app,query){
 const setting=app.setting
 if(typeof setting?.open!=="function"||typeof setting.openTabById!=="function")return false
 try{
  if(!setting.activeTab)await setting.open()
  const tab=await setting.openTabById("hotkeys")
  const target=tab||setting.activeTab
  if(target?.id==="hotkeys"||target===tab){
   if(typeof target?.setQuery==="function")target.setQuery(query)
   else if(target?.searchComponent?.setValue){
    target.searchComponent.setValue(query)
    const input=target.searchComponent.inputEl
    if(input)input.dispatchEvent(new input.ownerDocument.defaultView.Event("input",{bubbles:true}))
   }
  }
  return true
 }catch{return false}
}
// Language is a device preference. Switching it must not commit vault edits.
function choiceKeys(group){
 group.onkeydown=e=>{
  const buttons=Array.from(group.children)
  const i=buttons.indexOf(e.target)
  if(i<0)return
  const next=adjacentChoice(e,i,buttons.length,true)
  if(next==null||next===i)return
  const b=buttons[next]
  b.click()
  // A language change may have rebuilt the entire settings section.
  if(b.isConnected)b.focus({preventScroll:true})
 }
}
function languagePicker(parent,plugin,t){
 const row=preferenceRow(parent,t("界面语言","Language"))
 const group=el(row,"xr-h-langs sv-pref-choices",null,"span")
 group.setAttribute("role","group")
 group.setAttribute("aria-label",t("界面语言","Language"))
 choiceKeys(group)
 for(const [mode,label] of [["auto",t("自动","Auto")],["zh","中文"],["en","English"]]){
  const button=keyboardButton(group,"xr-h-lang",label,()=>{
   if(plugin.guideMode===mode)return
   const container=parent.closest(".xr-settings-page").parentElement
   setGuideMode(plugin,mode)
   // Switching between Auto and the current language may not rebuild the dialog.
   for(const item of group.children)item.setAttribute("aria-pressed",String(item.dataset.mode===mode))
   container?.querySelector(".xr-h-lang[aria-pressed=true]")?.focus({preventScroll:true})
  })
  button.dataset.mode=mode
  button.lang=mode==="auto"?plugin.guideLang:mode
  button.setAttribute("aria-pressed",String(mode===plugin.guideMode))
  if(mode==="auto")button.title=t("跟随 Obsidian 或系统语言","Follow Obsidian or system language")
 }
}
function hotkeySettings(parent,tab,t){
 const plugin=tab.p
 const label=t("自定义快捷键","Customize hotkeys")
 const section=preferenceRow(parent,label)
 section.classList.add("xr-h-config")
 const row=el(section,"xr-h-action")
 const command=el(row,"dropdown",null,"select")
 command.setAttribute("aria-label",label)
 for(const [index,cmd] of guideCommands.entries())el(command,"",t(cmd.name,cmd.en),"option").value=String(index)
 command.selectedIndex=tab.hotkeyIndex||0
 const assigned=el(section.parentElement.querySelector(".xr-pref-label"),"xr-h-assigned sv-pref-help",null,"span")
 assigned.setAttribute("aria-live","polite")
 const selected=()=>guideCommands[command.selectedIndex]
 const query=()=>t(selected().name,selected().en)
 const go=keyboardButton(row,"xr-h-settings",t("配置","Configure"),async()=>{
  go.disabled=true
  tab.keepDraft=true
  const opened=await openHotkeyPane(plugin.app,query())
  go.disabled=false
  if(!opened&&row.isConnected){
   tab.keepDraft=false
   manual.hidden=false
   refresh()
  }
 })
 go.title=t("在 Obsidian 快捷键设置中修改","Configure in Obsidian’s hotkey settings")
 go.setAttribute("aria-label",go.title)
 const manual=el(section,"xr-h-copy sv-pref-help")
 manual.hidden=typeof plugin.app.setting?.openTabById==="function"
 go.hidden=!manual.hidden
 let bindings
 const refresh=()=>{
  assigned.replaceChildren()
  const combos=bindings?.keys[selected().id]
  if(bindings?.known&&combos.length)for(const combo of combos)el(assigned,"",combo,"kbd")
  else assigned.textContent=bindings?.known?t("未绑定","Unassigned"):t("在设置中查看","Check in Settings")
  if(!manual.hidden){
   manual.replaceChildren()
   manual.append(t("在 Obsidian 的「设置 → 快捷键」中搜索 ","In Obsidian, open Settings → Hotkeys and search for "))
   el(manual,"xr-h-query",query(),"strong")
   manual.append(t("。点击命令旁的「＋」，按下想用的组合键。",". Click + next to the command and press your shortcut."))
  }
 }
 command.onchange=()=>{tab.hotkeyIndex=command.selectedIndex;refresh()}
 refresh()
 guideBindings(plugin).then(data=>{
  if(!tab.containerEl.contains(section))return
  bindings=data
  refresh()
 })
}

// Each section owns a draft. Only a validated Save applies it to this vault.
// Scan once per note, regardless of the number of decks that contain it.

module.exports={choiceKeys,hotkeySettings,languagePicker};
