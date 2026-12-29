'use strict';
const obsidian=require('obsidian');
const {Notice}=obsidian;
const {isProgress,isScope,jsonFile}=require('./quiz-store');
const {makeLibrary}=require('./library');
const {allowed,includesPath,moveScope}=require('./scope');
const {studyView}=require('./study-view');
const {preferences}=require('./collections');

// The host owns all Obsidian registrations. Quiz has its own save queue and directory.
module.exports=class QuizPractice {
  constructor(host,dir){
    this.app=host.app;
    this.directory=dir;
    if(host.skins)this.openSkins=()=>host.skins.open();
    this.registerEvent=event=>host.registerEvent(event);
    this.addCommand=command=>host.addCommand(command);
    const progress=jsonFile(this.app.vault.adapter,dir+'/data.json');
    this.loadData=progress.load;
    this.saveData=progress.save;
  }
  async onload(){
    this.writing=Promise.resolve();
    this.scopeWrites=Promise.resolve();
    this.groupWrites=Promise.resolve();
    let cfg=preferences();
    this.disposed=false;
    const {vault,workspace:w}=this.app;
    this.rules=Object.create(null);
    let disk;
    if(vault.adapter && this.directory){
      const dir=this.directory;
      disk=jsonFile(vault.adapter,dir+'/question-index.json');
      this.scopeFile=jsonFile(vault.adapter,dir+'/study-scope.json');
      this.groupsFile=jsonFile(vault.adapter,dir+'/study-groups.json');
      try{cfg=preferences(await this.groupsFile.load())}
      catch{
        this.groupsLocked=true;
        new Notice('选择题组读取失败，已保留原文件，本次暂停写入分组。');
      }
      try{
        const saved=await this.scopeFile.load();
        if(saved!==null){
          if(!isScope(saved))throw Error('scope');
          Object.assign(this.rules,saved.rules);
        }
      }catch{
        this.scopeLocked=true;
        new Notice('学习范围读取失败，暂用默认范围。原文件已保留。');
      }
    }
    if(this.disposed)return;
    this.library=makeLibrary(vault,disk,msg=>new Notice(msg),this.rules);
    const start=request=>{
      if(this.disposed)return;
      if(this.dialog){
        const content=this.dialog.contentEl;
        content.ownerDocument.defaultView?.focus?.();
        content.focus({preventScroll:true});
        return;
      }
      this.study?.returnToNote?.();
      const {PracticeModal}=require('./practice-modal');
      this.dialog=new PracticeModal(this,request);
      this.dialog.open();
    };
    this.study=studyView(this,start,cfg);
    this.addCommand({id:'practice',name:'开始刷题',callback:()=>this.study.launch()});
    w?.onLayoutReady?.(()=>{
      if(this.disposed)return;
      if(vault.on)for(const event of ['create','modify','rename','delete']) {
        this.registerEvent(vault.on(event,(file,old)=>{
          if(this.disposed||!file)return;
          const previous=event==='rename'&&typeof old==='string'?old:'';
          const before=previous&&this.inScope(previous);
          if(previous){
            this.library.rename(previous,file.path);
            this.renameScope(previous,file.path);
          }
          if(file.children!==undefined||before||this.inScope(file.path)||/^易记题库\/题目\//.test(file.path)||/^易记题库\/题目\//.test(previous))this.schedule();
        }));
      }
      if(w.on)this.registerEvent(w.on('file-menu',(menu,file)=>{
        if(this.disposed||!allowed(file?.path)||(!file.children&&!/\.md$/i.test(file.path)))return;
        const included=this.inScope(file.path);
        menu.addItem(item=>item.setTitle(included?'移出学习范围':'加入学习范围')
          .setIcon(included?'book-minus':'book-plus').onClick(()=>this.scope(file.path,!included)));
      }));
      this.schedule(0);
    });
  }
  schedule(delay=650){
    clearTimeout(this.syncHandle);
    this.syncHandle=setTimeout(async()=>{
      if(this.disposed)return;
      try{
        const [{banks,markerWarning,markerLocation},data]=await Promise.all([this.library.all(),this.getProgress()]);
        if(!this.disposed)this.study.update(banks,this.latest||data,markerWarning,markerLocation);
      }catch{if(!this.disposed)new Notice('题库暂时不能同步，请检查文件权限。')}
    },delay);
  }
  inScope(path){return includesPath(path,this.rules)}
  scope(path,value){
    if(this.disposed||!allowed(path))return;
    if(this.scopeLocked){new Notice('学习范围文件读取失败，暂时不能修改。');return}
    delete this.rules[path];
    if(this.inScope(path)!==value)this.rules[path]=value;
    this.saveScope();
    this.study.render();
    this.schedule(0);
    if(value && !this.study.visible)new Notice('已加入学习范围。点左侧圆形 R 图标展开面板。');
  }
  renameScope(before,after){
    if(!Object.keys(this.rules).some(k=>k===before||k.startsWith(before+'/')))return;
    const moved=moveScope(this.rules,before,after);
    for(const key of Object.keys(this.rules))delete this.rules[key];
    Object.assign(this.rules,moved);
    this.saveScope();
  }
  saveScope(){
    const data={version:1,rules:{...this.rules}};
    this.scopeWrites=this.scopeWrites.then(()=>this.scopeFile?.save(data))
      .catch(()=>new Notice('本次范围变更仅在当前窗口生效，请检查存储权限。'));
  }
  async getProgress(){
    await this.writing;
    if(this.latest)return JSON.parse(JSON.stringify(this.latest));
    const loaded=await this.loadData();
    if(loaded!=null&&!isProgress(loaded))throw Error('存档格式不兼容，已停止写入。');
    return loaded;
  }
  putProgress(data,graded=true){
    this.latest=data;
    if(graded&&!this.disposed)this.study.update(null,data);
    const job=this.writing.then(()=>this.saveData(data));
    this.writing=job.catch(()=>{new Notice('选择题进度未能保存，请检查存储空间。')});
    return job;
  }
  onunload(){
    this.disposed=true;
    clearTimeout(this.syncHandle);
    this.dialog?.close();
    this.study?.dispose();
  }
};
