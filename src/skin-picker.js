'use strict';
const {Modal,Notice,setIcon}=require('obsidian');
const {createSkinStore,importId}=require('./skin-store');
const {createSkinTheme}=require('./skin-theme');
const {presets}=require('./skin-presets');
const {budget}=require('./skin-file');
const {localText}=require('./language');

function element(parent,tag,cls,text){
  const el=parent.ownerDocument.createElement(tag);
  el.className=cls;
  if(text!=null)el.textContent=text;
  parent.appendChild(el);
  return el;
}
function action(parent,cls,label,icon,fn){
  const b=element(parent,'button',cls);
  b.type='button';b.title=label;b.setAttribute('aria-label',label);
  if(icon)setIcon?.(b,icon);
  b.onclick=fn;
  return b;
}
function swatch(row,style){
  const chip=element(row,'span','xrs-swatch');
  chip.setAttribute('aria-hidden','true');
  if(style?.id)chip.setAttribute('data-art',style.id);
  const c=style?.look?.colors||style||{};
  for(const key of ['surface','quiz','recall'])if(c[key])chip.style.setProperty('--xrs-swatch-'+key,c[key]);
  if(['M','K','N','O','B','C'].includes(style?.id)){
    const file=({M:'sunset',K:'sunset',N:'daylight',O:'ocean',B:'weave',C:'satin'})[style.id];
    const art=require('./skin-art')['纹理/'+file+'.png'];
    chip.style.setProperty('--xrs-image','url("data:image/png;base64,'+art+'")');
  }
}
function failure(t,err){
  const labels={
    UNSUPPORTED_VERSION:t('无法识别这个皮肤版本','Unsupported skin version'),
    UNSUPPORTED_FIELD:t('包含未开放的字段','Unsupported field'),
    MISSING_ASSET:t('缺少引用的图片','Missing image'),
    PATH:t('图片路径无效','Invalid image path'),
    DUPLICATE_PATH:t('图片路径重复','Duplicate image path'),
    DECODE:t('无法解码 PNG 图片','Cannot decode PNG'),
    OVER_BUDGET:t('文件或图片超出限制','File or image exceeds size limits'),
    ENCRYPTED:t('不支持加密压缩包','Encrypted archive'),
    ZIP_FILES:t('ZIP 需要 skin.json 和本地 PNG','ZIP must contain skin.json and local PNG files'),
    DAMAGED:t('压缩包校验失败','Damaged archive'),
    EMPTY:t('没有可用的样式','Empty collection'),
    CHANGED:t('皮肤目录已更新，请重新加载插件','Skin list changed. Please reload the plugin.'),
    WRITE:t('写入副本失败','Could not save the copy'),
    APPLY:t('皮肤已保存，界面刷新失败，请重新加载插件','Skins saved. Reload the plugin to refresh the appearance.'),
    CATALOG:t('无法读取皮肤列表，原有数据已保留','Could not open the skin library. Original data was preserved.'),
    RESTORED:t('已选皮肤不可用，已恢复默认','The selected skin is unavailable. Default appearance restored.'),
    UNSAVED:t('本次使用默认外观，选择未能保存','Default appearance is in use. Could not save the change.')
  };
  const at=err.at?.match(/group\[(\d+)\](?:\.style\[(\d+)\])?/);
  const location=at?t('第 '+at[1]+' 组'+(at[2]?'第 '+at[2]+' 套':'')+'，','Group '+at[1]+(at[2]?', style '+at[2]:'')+' — '):'';
  return location+(labels[err.code]||t('操作未完成，请检查文件格式和库的写入权限','Check the file format and vault write access.'));
}

function createSkinPicker(plugin){
  const theme=createSkinTheme(plugin),buttons=new Set();
  const t=(zh,en)=>localText(plugin)(zh,en);
  let dialog=null;
  const warn=code=>{if(!plugin.dead)new Notice(failure(t,{code}))};
  function refresh(){
    for(const update of buttons)update();
  }
  const store=createSkinStore(plugin.app.vault,plugin.manifest,{
    onWarning:warn,onChange:value=>{theme.apply(value);refresh()}
  });
  const ready=store.open().catch(()=>warn('CATALOG'));
  const workspace=plugin.app.workspace;
  plugin.registerEvent(workspace.on('window-open',(_,win)=>theme.attach(win?.document)));
  plugin.registerEvent(workspace.on('window-close',(_,win)=>theme.detach(win?.document)));
  plugin.registerEvent(workspace.on('layout-change',()=>{if(store.active)theme.sync()}));
  function open(){
    if(dialog||plugin.dead)return;
    class SkinPicker extends Modal{
      onOpen(){
        this.modalEl.classList.add('xrs-modal');
        this.modalEl.setAttribute('aria-label',t('皮肤','Skins'));
        this.setTitle?.(t('皮肤','Skins'));
        this.containerEl?.classList.add('xrs-overlay');
        const root=this.contentEl;
        root.replaceChildren();
        this.opened=new Set([store.selectedGroup()||0]);
        this.busy=false;
        this.first=element(root,'div','xrs-first');
        this.nav=element(root,'div','xrs-list');
        this.nav.setAttribute('aria-label',t('选择皮肤','Choose a skin'));
        const foot=element(root,'div','xrs-footer');
        const upload=element(foot,'input','xrs-file');
        upload.type='file';upload.hidden=true;
        upload.accept='.json,.zip,application/json,application/zip';
        upload.onchange=()=>{const file=upload.files?.[0];upload.value='';if(file)this.importFile(file)};
        const label=t('导入皮肤','Import skins');
        const add=action(foot,'xrs-import',label,'file-input',()=>upload.click());
        element(add,'span','',label);
        element(foot,'span','xrs-format','JSON / ZIP');
        this.status=element(root,'div','xrs-status');
        this.status.setAttribute('role','status');
        root.ondragover=e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();e.stopPropagation();root.classList.add('xrs-drag')}};
        root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.classList.remove('xrs-drag')};
        root.ondrop=e=>{
          e.preventDefault();e.stopPropagation();root.classList.remove('xrs-drag');
          const files=e.dataTransfer?.files;
          if(files?.length===1)this.importFile(files[0]);
          else this.tell(t('请一次选择一个文件','Choose one file at a time'),true);
        };
        ready.then(()=>{
          if(dialog!==this)return;
          this.opened.add(store.selectedGroup()||0);
          this.paint();
          if(store.locked)this.tell(failure(t,{code:'CATALOG'}),true);
          this.nav.querySelector?.('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest'});
        });
      }
      tell(text,error=false){
        this.status.textContent=text;this.status.classList.toggle('is-error',error);
      }
      async run(fn){
        if(this.busy||plugin.dead)return;
        this.busy=true;this.contentEl.setAttribute('aria-busy','true');
        try{await fn()}
        catch(err){
          if(dialog===this)this.tell(failure(t,err),true);
          else if(!plugin.dead)new Notice(failure(t,err));
        }finally{
          this.busy=false;this.contentEl.removeAttribute('aria-busy');
        }
      }
      importFile(file){
        return this.run(async()=>{
          if(file.size>budget.source){this.tell(failure(t,{code:'OVER_BUDGET'}),true);return}
          this.tell(t('正在检查皮肤…','Checking skins…'));
          const added=await store.install(new Uint8Array(await file.arrayBuffer()));
          if(dialog!==this)return;
          for(const g of added)this.opened.add(g.id);
          this.paint();
          const entry=this.nav.querySelector('[data-group="'+added[0].id+'"]');
          entry?.scrollIntoView?.({block:'start'});
          entry?.querySelector('button')?.focus({preventScroll:true});
          const n=added.reduce((n,g)=>n+g.styles.length,0);
          this.tell(t('已导入 '+n+' 套，当前外观未变。','Imported '+n+' skins. Selection unchanged.'));
        });
      }
      option(parent,id,style){
        const label=style?.name||t('默认','Default');
        const row=action(parent,'xrs-option',label,null,()=>this.run(async()=>{
          await store.choose(id);
          if(dialog===this)this.close();
        }));
        row.setAttribute('aria-pressed',String(store.state.selected===id));
        swatch(row,style);element(row,'span','xrs-label',label);
        if(id===store.state.selected)setIcon?.(element(row,'span','xrs-check'),'check');
      }
      askRemove(group,row){
        const old=this.nav.querySelector('.xrs-confirm');old?.remove();
        const prompt=element(row,'div','xrs-confirm');
        element(prompt,'span','',store.selectedGroup()===group.id?
          t('移除该组副本并恢复默认？','Remove this group and return to default?'):t('移除这组皮肤副本？','Remove this local group?'));
        const no=action(prompt,'xrs-cancel',t('取消','Cancel'),null,()=>{prompt.remove();row.querySelector('button').focus()});
        no.textContent=no.title;no.focus();
        const yes=action(prompt,'xrs-remove',t('移除','Remove'),null,()=>this.run(async()=>{
          await store.remove(group.id);
          if(dialog!==this)return;
          this.opened.delete(group.id);this.paint();this.tell(t('已移除副本','Local copy removed'));
        }));
        yes.textContent=yes.title;
      }
      group(id,label,styles){
        const group=element(this.nav,'section','xrs-group');
        group.setAttribute('data-group',String(id));
        if(id===store.selectedGroup()||!id&&store.active&&!store.selectedGroup())group.classList.add('is-current');
        const head=element(group,'div','xrs-group-head');
        const title=action(head,'xrs-expand',label,'chevron-down',()=>{
          if(this.opened.has(id))this.opened.delete(id);else this.opened.add(id);
          show();
        });
        element(title,'span','xrs-label',label);
        element(title,'span','xrs-n',String(styles.length));
        if(id)action(head,'xrs-trash',t('移除','Remove')+' · '+label,'trash-2',()=>this.askRemove(groupInfo,group));
        const groupInfo={id};
        const list=element(group,'div','xrs-items');
        list.id='xrs-items-'+id;title.setAttribute('aria-controls',list.id);
        const show=()=>{
          const visible=this.opened.has(id);
          title.setAttribute('aria-expanded',String(visible));list.hidden=!visible;
          if(visible&&!list.childElementCount)styles.forEach((s,i)=>this.option(list,id?importId(id,i):s.id,s));
        };
        show();
      }
      paint(){
        this.first.replaceChildren();this.nav.replaceChildren();
        this.option(this.first,'default');
        this.group(0,t('内置皮肤','Built-in skins'),Array.from('MNBKLOACDEFGHIJ',id=>presets.find(p=>p.id===id)));
        for(const group of store.state.groups)this.group(group.id,group.name,group.styles);
      }
      onClose(){
        if(dialog===this)dialog=null;
        this.contentEl.ondragover=this.contentEl.ondragleave=this.contentEl.ondrop=null;
        this.contentEl.replaceChildren();
      }
    }
    dialog=new SkinPicker(plugin.app);dialog.open();
  }
  function settings(parent){
    const box=element(parent,'section','sv-pref-section xrs-preference');
    const head=element(box,'div','sv-group-head');
    element(head,'h3','',t('皮肤','Skins'));
    const b=action(head,'xrs-current',t('切换皮肤','Change skin'),null,open);
    const update=()=>{
      b.replaceChildren();swatch(b,store.active?.style);
      element(b,'span','xrs-label',store.active?.style.name||t('默认','Default'));
      setIcon?.(element(b,'span','xrs-check'),'chevron-right');
    };
    buttons.add(update);update();
    return ()=>buttons.delete(update);
  }
  return {ready,open,settings,dispose(){dialog?.close();store.dispose();theme.dispose();buttons.clear()}};
}
module.exports={createSkinPicker};
