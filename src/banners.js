'use strict';
// Confirm changes to matching and title synchronization.
const {el,keyboardButton}=require('./elements')
const {indexPendingMessage,localText}=require('./language')
const {matchingRules}=require('./parser')

module.exports={
 bannerParent(){return this.dock?.closest?.(".sv-panel")||this.dock},
 placeBanner(bar){
  const parent=this.bannerParent()
  if(parent===this.dock)parent.prepend(bar)
  else parent.insertBefore(bar,this.dock.parentElement)
 },
 // A pending decision also survives turning sync off and back on.
 showSyncBanner(){
  const pending=this.s.pendingTitleSync
  if(this.dead||!pending||this.s.pendingRules||!this.studyVisible||!this.dock){
   this.syncBanner?.remove();this.syncBanner=null
   return
  }
  const t=localText(this),on=this.s.options.syncByTitle
  const count=pending.count
  const key=JSON.stringify([this.guideLang,on,count])
  if(this.syncBanner?.parentElement===this.bannerParent()&&this.syncBanner.key===key)return
  this.syncBanner?.remove()
  const bar=this.syncBanner=el(this.dock,"xr-rule-banner xr-sync-banner",null,"section")
  bar.key=key
  this.placeBanner(bar)
  const body=el(bar,"xr-rule-body")
  body.setAttribute("aria-live","polite")
  const title=on?t("是否保留同名题同步？","Keep matching titles in sync?"):t("是否保留同步后的打卡记录？","Keep the shared review counts?")
  el(body,"",title,"strong")
  bar.setAttribute("aria-label",title)
  const detail=el(body,"xr-rule-detail",t("共影响 "+count+" 道题。",count+" questions affected."))
  const buttons=el(bar,"xr-rule-actions")
  const undo=keyboardButton(buttons,"xr-sync-restore",t("恢复原记录","Restore reviews"),()=>resolve("restore"))
  undo.title=t("关闭同步，将这些题恢复到同步前的打卡次数。","Turn off sync and restore the counts from before synchronization.")
  const keep=keyboardButton(buttons,"xr-sync-keep mod-cta",on?t("保留同步","Keep sync"):t("保留","Keep"),()=>resolve("keep"))
  const resolve=async action=>{
   if(undo.disabled||this.syncBanner!==bar)return
   keep.disabled=undo.disabled=true
   try{
    await this.resolveTitleSync(action)
    if(action==="restore")this.settingsTab?.refreshSync()
   }catch{
    if(this.syncBanner!==bar||this.dead)return
    detail.textContent=t("未能保存，请重试。","Could not save. Try again.")
    keep.disabled=undo.disabled=false
   }
  }
 },
 resolveTitleSync(action){
  const pending=this.s.pendingTitleSync
  if(!pending||!["keep","restore"].includes(action))return Promise.reject(Error("No pending synchronization"))
  const restore=action==="restore"
  return this.savePreferences(restore?{syncByTitle:false}:{},restore,null,{action,pending})
 },
 showRuleBanner(action=null){
  const pending=this.s.pendingRules
  if(this.dead||!pending)return
  const t=localText(this),before=pending.before,current=matchingRules(this.s.options)
  if(!this.dock||!this.studyVisible)return
  const banner=this.ruleBanner??=el(this.dock,"xr-rule-banner",null,"section")
  this.placeBanner(banner)
  banner.replaceChildren()
  banner.lang=this.guideLang
  banner.setAttribute("aria-label",t("题目识别规则","Question matching"))
  const body=el(banner,"xr-rule-body")
  body.setAttribute("aria-live","polite")
  body.setAttribute("aria-atomic","true")
  const title=el(body,"",null,"strong")
  const detail=el(body,"xr-rule-detail")
  const buttons=el(banner,"xr-rule-actions")
  const total=pending.from+" → "+pending.to
  if(!action){
   title.textContent=t("是否保留新的题目识别规则？","Keep the new question matching rules?")
   const changes=[]
   for(const [a,b,label] of [[before,current,t("新增 ","Added ")],[current,before,t("移除 ","Removed ")]]){
    const diff=[...b.levels.filter(n=>!a.levels.includes(n)).map(n=>"H"+n),...b.prefixes.filter(x=>!a.prefixes.includes(x))]
    if(diff.length)changes.push(label+diff.join(t("、",", ")))
   }
   detail.textContent=[t("应背题数 ","Questions to review ")+total,...changes].join(" · ")
   detail.title=detail.textContent
   keyboardButton(buttons,"xr-rule-restore",t("恢复原规则","Restore previous rules"),()=>this.showRuleBanner("restore"))
   keyboardButton(buttons,"xr-rule-keep mod-cta",t("保留","Keep"),()=>this.showRuleBanner("keep"))
   const dismiss=keyboardButton(buttons,"xr-rule-dismiss","×",()=>this.showRuleBanner("dismiss"))
   dismiss.title=t("保留新规则并关闭提示","Keep the new rules and dismiss this message")
   dismiss.setAttribute("aria-label",dismiss.title)
   return
  }
  const restore=action==="restore",dismiss=action==="dismiss"
  const lost=Object.keys(pending.removed.marks).length+Object.keys(pending.removed.skip).length
  if(restore){
   title.textContent=t("恢复上一次的识别规则？","Restore the previous matching rules?")
   const preview=this.previewMatching(before,{},true)
   detail.textContent=t("恢复后应背 "+preview.total+" 题。其他设置保持不变。","You’ll have "+preview.total+" questions to review. Your other settings will stay the same.")
   if(preview.newConflicts)detail.textContent+=t("其中 "+preview.newConflicts+" 道题会重名，重名期间会暂停打卡。"," This will pause reviews for "+preview.newConflicts+" conflicting questions.")
  }else{
   title.textContent=dismiss?t("保留新规则并关闭提示？","Keep the new rules and close this message?"):t("确认保留新的识别规则？","Keep these matching rules?")
   detail.textContent=lost?t("确认后，因重名移除的 "+lost+" 条打卡或免背记录将无法恢复。","The "+lost+" review or exclusion records removed because of duplicate questions will be permanently deleted."):
    t("新规则已保存。确认后，将无法从这里恢复上一次的规则。","Your new rules are saved. Once you confirm, this option to restore your previous rules will go away.")
  }
  const back=keyboardButton(buttons,"xr-rule-back",t("返回","Back"),()=>{
   this.showRuleBanner()
   banner.querySelector(".xr-rule-"+action)?.focus()
  })
  const label=restore?t("确认恢复","Restore rules"):dismiss?t("保留并关闭","Keep and close"):t("确认保留","Keep rules")
  const version=this.version
  const confirm=keyboardButton(buttons,"xr-rule-confirm mod-cta",label,async()=>{
   if(this.s.pendingRules!==pending||confirm.disabled)return
   if(restore&&version!==this.version){
    this.showRuleBanner(action)
    el(banner.querySelector(".xr-rule-body"),"xr-rule-detail",t("笔记或进度有更新，请核对后再次确认。","Your notes or progress changed. Check the updated count and confirm again."))
    return
   }
   confirm.disabled=back.disabled=true
   try{
    await this.savePreferences(restore?{matching:before}:{},restore,restore?"restore":"keep")
    banner.remove()
    this.ruleBanner=null
    this.settingsTab?.refreshRules()
   }catch(error){
    if(!this.dead&&this.s.pendingRules){
     this.showRuleBanner(action)
     el(banner.querySelector(".xr-rule-body"),"xr-pref-error",error?.code==="INDEX_PENDING"?indexPendingMessage(this):
      t("未能完成操作，请检查当前状态后重试。","Couldn’t complete that change. Check the current rules and try again."))
    }
   }
  })
  back.focus({preventScroll:true})
 },
 async openPreferences(){return this.studyArea?.settings("recall")},
}
