'use strict';
const obsidian=require('obsidian');
const {productName}=require('./brand');
const {Modal,Notice,Component,MarkdownRenderer}=obsidian;
const {createMediaRenderer}=require('./media');
const {mount}=require('./ui');
const {orderIcons}=require('./order-menu');

// Render links and equations with the source note's path. The offline preview
// and older hosts use the plain-text copy already placed in the answer panel.
function renderExplanation(app,host,question){
  if(!Component||!MarkdownRenderer?.render)return;
  const owner=new Component();
  const content=host.ownerDocument.createElement('div');
  content.className='markdown-rendered yp-rendered';
  let active=true;
  function release(){
    if(!active)return;
    active=false;owner.unload();
  }
  async function render(){
    try{
      owner.load();
      await MarkdownRenderer.render(app,question.explanation,content,question.path||'',owner);
      if(active)host.replaceChildren(content);
    }catch{
      // Keep the readable text when a renderer or a third-party processor fails.
      release();
    }
  }
  render();
  return release;
}
class PracticeModal extends Modal {
  constructor(plugin,request) {
    super(plugin.app);
    this.plugin=plugin;
    this.request=request;
    this.modalEl.classList.add('yp-modal');
    this.modalEl.setAttribute('aria-label',productName+' · 选择题');
  }
  async onOpen(){
    // Obsidian attaches a modal to the focused window. Move the full overlay
    // before mounting so keyboard, media and sizing use the main document.
    const doc=this.app.workspace?.containerEl?.ownerDocument;
    if(this.containerEl&&doc?.body&&this.containerEl.ownerDocument!==doc){
      doc.body.appendChild(this.containerEl);
      doc.defaultView?.focus?.();
    }
    this.closed=false;
    const root=this.contentEl;
    root.textContent='正在读取题库…';
    try{
      const [{banks,skipped,markerWarning,markerLocation},store]=await Promise.all([
        this.plugin.library.all(),this.plugin.getProgress()
      ]);
      if(this.closed)return;
      this.plugin.study.update(banks,store,markerWarning,markerLocation);
      if(!banks.length){
        root.textContent=markerWarning || '没有找到可练习的题目。右键笔记或文件夹选择「加入学习范围」，也可把 Markdown 放到「题库」文件夹。'+(skipped?' 已跳过 '+skipped+' 项。':'');
        return;
      }
      const cfg=this.plugin.study.config;
      const data=store||{version:1,stats:{},sessions:{},layout:'1234'};
      // A command can run before initial indexing. Resolve the now-current
      // selection here too, so a cold launch never bypasses answer conflicts.
      const request=this.request||this.plugin.study.currentRequest();
      if(!request.ids.length){this.close();this.plugin.study.chooseScope();return}
      const view=this.plugin.study.resolve(request,banks,data);
      data.bank=view.id;data.mode=request.mode;
      if(request.mode==='wrong'&&cfg.mode)data.order=cfg.mode;
      if(cfg.layout)data.layout=cfg.layout;
      if(markerWarning)new Notice(markerWarning);
      this.unmount=mount(root,[view],data,(snapshot,graded)=>this.plugin.putProgress(snapshot,graded),skipped,
        (host,q)=>renderExplanation(this.app,host,q),createMediaRenderer(this.app,obsidian),this.plugin.study.hints,{
          setIcon:obsidian.setIcon,close:()=>this.close(),openSkins:this.plugin.openSkins,
          // Obsidian handles Esc before the event reaches the focused button.
          // While a popover is visible, it gets the first chance to dismiss itself.
          onEscape:dismiss=>{
            if(!obsidian.Scope||!this.app.keymap)return;
            const scope=new obsidian.Scope(this.scope);
            scope.register([],'Escape',event=>{
              if(!event.isComposing&&!event.repeat)dismiss();
              return false;
            });
            this.app.keymap.pushScope(scope);
            return ()=>this.app.keymap.popScope(scope);
          },
          menu:(anchor,values,current,select)=>{
            if(!anchor||!obsidian.Menu)return false;
            const menu=new obsidian.Menu();
            for(const [key,label] of values)menu.addItem(item=>{
              item.setTitle(label);
              if(orderIcons[key])item.setIcon?.(orderIcons[key]);
              item.setChecked?.(key===current);
              item.onClick(()=>{if(!this.closed&&anchor.isConnected)select(key)});
            });
            const rect=anchor.getBoundingClientRect();
            menu.showAtPosition({x:rect.left,y:rect.bottom},anchor.ownerDocument);
            return true;
          }
        });
    }catch(error){
      if(!this.closed)root.textContent='打开失败，原题和存档已保留。'+(error.message||'');
    }
  }
  onClose(){
    this.closed=true;
    this.unmount?.();
    this.contentEl.replaceChildren();
    if(this.plugin.dialog===this)this.plugin.dialog=null;
    if(this.plugin.latest)this.plugin.study.update(null,this.plugin.latest);
  }
}
module.exports={PracticeModal};
