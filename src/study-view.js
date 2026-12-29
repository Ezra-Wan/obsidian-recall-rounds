'use strict';
const api=require('obsidian');
const {joinStudyArea,studyTools}=require('./study-area');
const {catalog,unique,groupsFor}=require('./collections');
const {studyGroupEditor,studyGroupHead,studyGroupRow,studyListScroll,studyDeferRefresh}=require('./group-controls');
const {inspectQuizNote}=require('./quiz-check');
const {allowed}=require('./scope');
const {modes,layouts}=require('./session');
const {optionLabel}=require('./question-text');
const visibleKey='study-view:visible:v1';

function studyView(plugin,start,cfg){
  const {app}=plugin,w=app.workspace;
  let area,frame,root,ui,preferencesEl,tipsEl,preferenceText=zh=>zh;
  let visible=true,page='home',wrongOnly=false,previous,ready=false,detail=null;
  let banks=[],db=catalog([]),stats={},progress=null,groups=[],dataWarning='',saveWarning=false;
  const nameCounts=new Map(),paths=new Map();
  const answers=new Map(),known=new Set(cfg.tips);
  function on(event,fn){if(w?.on)plugin.registerEvent(w.on(event,fn))}
  try{
    const saved=app.loadLocalStorage?app.loadLocalStorage(visibleKey):
      JSON.parse(window.localStorage.getItem(app.vault.getName()+':'+visibleKey));
    if(typeof saved==='boolean')visible=saved;
  }catch{}
  w?.trigger?.('study-view:query-v1',v=>{if(typeof v==='boolean')visible=v});
  function setVisible(v){
    if(plugin.disposed||typeof v!=='boolean'||visible===v)return;
    visible=v;
    if(!visible){closeEditors();plugin.dialog?.close()}
    area?.sync();
  }
  function toggle(){
    if(plugin.disposed)return;
    setVisible(!visible);
    try{
      if(app.saveLocalStorage)app.saveLocalStorage(visibleKey,visible);
      else window.localStorage.setItem(app.vault.getName()+':'+visibleKey,JSON.stringify(visible));
    }catch{}
    w?.trigger?.('study-view:change-v1',visible);
  }
  function persist(){
    if(plugin.disposed)return;
    cfg.tips=[...known];
    if(plugin.groupsLocked){saveWarning=true;return}
    const snapshot=JSON.parse(JSON.stringify(cfg));
    plugin.groupWrites=plugin.groupWrites.then(()=>plugin.groupsFile?.save(snapshot))
      .then(()=>{if(saveWarning){saveWarning=false;render()}})
      .catch(()=>{
        if(!saveWarning&&!plugin.disposed)new api.Notice('选择题组暂时无法保存，请检查存储空间。');
        saveWarning=true;
      });
  }
  function dismiss(id){
    known.add(id);persist();
    if(tipsEl)renderTipsSettings();
  }
  const hints={
    visible:id=>!known.has(id),dismiss,
    layout:layout=>{cfg.layout=layout;persist()},
    mode:mode=>{if(['order','mix','random'].includes(mode)){cfg.mode=mode;persist()}}
  };
  const byId=id=>db.byId.get(id)?.bank;
  const namedGroup=()=>groups.find(g=>g.id===cfg.scopeGroup)||groups[0];
  const activeIds=()=>namedGroup()?.ids||[];
  const summary=ids=>db.join(ids,stats,answers);
  const label=b=>b.path&&nameCounts.get(b.name)>1?b.path.replace(/\.md$/i,''):b.name;
  function follow(file){
    if(!cfg.follow||!file?.path||detail||editor||plugin.dialog)return;
    const id=paths.get(file.path)?.id;
    if(!id)return;
    const matches=groups.filter(group=>group.ids.includes(id));
    if(matches.length!==1)return;
    const group=matches[0];
    if(group.id!==cfg.scopeGroup){cfg.scopeGroup=group.id;answers.clear()}
    revealGroup=group.id;
  }
  const refreshGroups=()=>groups=groupsFor(cfg,banks).filter(group=>group.id!=='ungrouped');
  let warningSource,hiddenWarning;
  function update(list,data,warning='',source){
    if(plugin.disposed)return;
    if(data){progress=data;stats=data.stats||{}}
    if(list){
      const initial=!ready;
      ready=true;banks=list.filter(b=>!b.path||plugin.inScope(b.path));db=catalog(banks,progress?.sessions);
      nameCounts.clear();paths.clear();
      for(const b of banks){
        nameCounts.set(b.name,(nameCounts.get(b.name)||0)+1);
        if(b.path)paths.set(b.path,b);
      }
      if(dataWarning!==warning)hiddenWarning=null;
      warningSource=source;
      refreshGroups();dataWarning=warning;
      if(initial)follow(w?.getActiveFile?.());
    }
    render();
    area?.changed?.();
  }
  function switchGroup(group){
    if(cfg.scopeGroup===group.id)return;
    cfg.scopeGroup=group.id;
    answers.clear();persist();
  }
  function back(){
    if(page==='resolve'){const target=previous?.from||'home';previous=null;go(target)}
    else go('home');
  }
  function go(next){
    page=next;
    if(page==='home'&&detail){detail.close();return}
    render(true);
  }
  function practice(ids,mode=wrongOnly?'wrong':cfg.mode,focus=null){
    if(plugin.disposed||!visible||!ids.length)return;
    const set=summary(ids);
    if(set.missing){new api.Notice('题库已变化，请重新选择。');return}
    if(set.conflicts.length){previous={from:page,ids,mode,focus};go('resolve');return}
    if(mode==='wrong'&&!set.wrong.length){render();return}
    if(detail)detail.close();
    start({ids,mode,focus,name:namedGroup()?.name,answers:new Map(answers)});
  }
  function currentRequest(){
    return {ids:activeIds(),mode:wrongOnly?'wrong':cfg.mode,name:namedGroup()?.name,answers:new Map(answers)};
  }
  function resolve(request,list,store){
    const set=catalog(list,store?.sessions).join(request.ids,store?.stats||{},request.answers);
    if(set.missing)throw Error('部分题库已变更，请重新选择。');
    if(set.conflicts.length)throw Error('题库存在新的答案冲突，请回到 Learn 选择来源。');
    let {questions,id,name}=set;
    if(request.name)name=request.name;
    if(request.focus){
      questions=set.wrong.filter(q=>q.id===request.focus);
      if(!questions.length)throw Error('这道题已经移出错题本。');
      id='retry:'+JSON.stringify([id,request.focus]);
    }
    return {id,name,questions,merge:set.merge};
  }
  function hint(parent,id,text){
    if(known.has(id))return;
    const row=ui.el(parent,'sv-hint');
    ui.el(row,'sv-grow',text,'span');
    ui.symbol(row,'x','关闭提示',()=>{dismiss(id);row.remove()});
  }
  function sourceWarning(set,ids){
    if(set.conflicts.length){
      const b=ui.button(root,'sv-warning',set.conflicts.length+' 道题答案不同，选择来源',()=>{
        previous={from:page,ids};go('resolve');
      });
      ui.icon(b,'chevron-right');
    }
  }
  function home(top=0){
    const create=studyGroupHead(ui,{
      labels:['选择题','错题本'],icons:['list-checks','book-x'],caption:'选择题',
      createTitle:'新建选择题组',create:()=>editGroup(),
      filtered:wrongOnly,change:next=>{
        wrongOnly=next;
        draw(list.scrollTop);
      }
    });
    create.disabled=!ready;
    const list=ui.el(root,'sv-group-list');
    // Only the rows change on a mode switch. The controls retain pointer
    // capture and keyboard focus and the list keeps its scroll position.
    function draw(top){
      list.replaceChildren();
      list.setAttribute('aria-label',wrongOnly?'错题本':'选择题组');
      list.classList.toggle('sv-filtered',wrongOnly);
      if(!ready)ui.el(list,'sv-muted','正在读取题库…');
      const seen=new Map();
      for(const group of groups){
        const key=JSON.stringify(group.ids);
        if(!seen.has(key)){
          const s=summary(group.ids);
          seen.set(key,{done:s.done,total:s.total,wrong:s.wrong.length});
        }
        const {done,total,wrong}=seen.get(key);
        const edit=()=>editGroup(group,'notes');
        const inspect=()=>{
          switchGroup(group);
          if(wrongOnly)go('wrong');else area.inspect('quiz');
        };
        studyGroupRow(list,{
          Menu:api.Menu,setIcon:api.setIcon,group,review:false,done:wrongOnly?wrong:done,total,edit,
          quantity:wrongOnly?wrong:null,
          editTitle:'编辑选择题组',editIcon:area?.groupEditIcon,remove:()=>deleteGroup(group),
          groups:()=>cfg.groups,reserved:['未分组'],
          rename:(deck,name)=>{
            if(plugin.disposed||plugin.groupsLocked)return '选择题组暂时无法保存。';
            // The list is filtered by available notes. Only change the stored name.
            deck.name=group.name=name;refreshGroups();persist();
          },
          details:{label:wrongOnly?'查看错题':'查看练习范围',open:inspect},
          metric:wrongOnly?'错题占比':'答题进度',empty:'暂无题目',
          goTitle:wrongOnly?'练习错题':done&&done<total?'继续练习':'开始练习',
          enabled:wrongOnly?wrong>0:total>0,
          go:()=>{
            const current=groups.find(g=>g.id===group.id);
            if(!current?.ids.length)return;
            switchGroup(current);practice(current.ids);
          }
        });
      }
      studyListScroll(list,top,revealGroup);revealGroup=null;
    }
    draw(top);
  }
  let editor=null,revealGroup=null;
  class SelectionDialog extends api.Modal{
    constructor(title,build,release){
      super(app);this.titleText=title;this.build=build;this.release=release;
    }
    onOpen(){
      const doc=w?.containerEl?.ownerDocument;
      if(this.containerEl&&doc?.body&&this.containerEl.ownerDocument!==doc){
        doc.body.appendChild(this.containerEl);doc.defaultView?.focus?.();
      }
      this.modalEl.classList.add('xr-modal');
      this.contentEl.classList.add('xr-dialog');
      this.setTitle(this.titleText);
      this.build(this,studyTools(this.contentEl,api.setIcon));
    }
    onClose(){
      this.release(this);this.contentEl.replaceChildren();
    }
  }
  function closeEditors(){
    editor?.close();detail?.close();
  }
  function popup(title,build){
    if(plugin.disposed||!visible||editor)return;
    editor=new SelectionDialog(title,build,dialog=>{
      if(editor===dialog){editor=null;plugin.groupDialog=null}
    });
    plugin.groupDialog=editor;editor.open();
  }
  function applyGroups(next,activate){
    cfg.groups=next;refreshGroups();
    if(activate){cfg.scopeGroup=activate;revealGroup=activate}
    else if(!next.some(g=>g.id===cfg.scopeGroup))cfg.scopeGroup=next[0]?.id||null;
    answers.clear();persist();render();
  }
  function deleteGroup(group){
    popup('删除组',(dialog,tools)=>{
      const box=dialog.contentEl;
      tools.el(box,'sv-remove-confirm','删除「'+group.name+'」？笔记和答题记录会保留。');
      const bar=tools.el(box,'xr-action-buttons sv-confirm-actions');
      const cancel=tools.button(bar,'xr-cancel','取消',()=>dialog.close());
      tools.button(bar,'mod-warning','删除',()=>{
        if(editor!==dialog)return;
        applyGroups(cfg.groups.filter(g=>g.id!==group.id));dialog.close();
      });
      cancel.focus();
    });
  }
  function editGroup(group=null,focus='name'){
    const deck=group?cfg.groups.find(g=>g.id===group.id):null;
    if(group&&!deck)return;
    const title=deck?'管理选择题组':'新建选择题组';
    popup(title,dialog=>{
      const notes=banks.map(b=>({path:b.path||b.name+'.md',id:b.id,count:b.questions.length}))
        .sort((a,b)=>a.path.localeCompare(b.path,'zh',{numeric:true}));
      // Legacy folders and Markdown notes can share a display name.
      const occupied=new Set();
      for(const note of notes){
        let path=note.path;
        for(let i=2;occupied.has(path);i++)path=note.path.replace(/\.md$/i,'')+' ('+i+').md';
        note.path=path;occupied.add(path);
      }
      const entered=new Set(deck?.ids||[]),available=new Set(notes.map(n=>n.id));
      const selected=new Set(notes.filter(n=>entered.has(n.id)).map(n=>n.path));
      const counts=new Map(notes.map(n=>[n.path,n.count]));
      studyGroupEditor(dialog,{
        title,groupLabel:'选择题组名称',groups:cfg.groups,deck,notes,counts,selected,
        t:zh=>zh,focus,reserved:['未分组'],
        commitGroup(name,checks){
          if(editor!==dialog||plugin.disposed)return '窗口已关闭。';
          const ids=notes.filter(n=>checks.has(n.path)).map(n=>n.id);
          if(ids.some(id=>!byId(id)))return '笔记已变化，请重新选择。';
          // Preserve unavailable members and the original order of surviving notes.
          const kept=(deck?.ids||[]).filter(id=>!available.has(id)||ids.includes(id));
          const id=deck?.id||'g-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
          const changed={...deck,id,name,ids:unique([...kept,...ids])};
          const next=deck?cfg.groups.map(g=>g.id===id?changed:g):[...cfg.groups,changed];
          applyGroups(next,!deck?id:null);
        }
      });
    });
  }
  function wrongView(){
    const ids=activeIds(),set=summary(ids);
    sourceWarning(set,ids);
    if(set.conflicts.length&&!set.wrong.length)return;
    if(!set.wrong.length){ui.el(root,'sv-muted','暂无错题');return}
    for(const [index,q] of set.wrong.entries()){
      const b=ui.button(root,'sv-option',String(index+1).padStart(2,'0')+'　'+q.stem,()=>practice(ids,'wrong',q.id));
      b.title=q.stem;ui.icon(b,'chevron-right');
    }
  }
  function conflictView(){
    const job=previous;
    const rows=summary(job.ids).conflicts;
    if(!rows.length){ui.button(root,'sv-alt sv-full','返回',back);return}
    const first=rows[0];
    ui.el(root,'sv-muted',rows.length+' 道题需要选择答案来源');
    ui.el(root,'sv-question',first.question.stem);
    for(const source of first.sources){
      const q=source.q;
      const pick=ui.button(root,'sv-source',source.q.path||source.bank.path||source.bank.name,()=>{
        answers.set(first.key,source.token);
        if(summary(job.ids).conflicts.length){render(true);return}
        previous=null;go(job.from);
        if(job.mode)practice(job.ids,job.mode,job.focus);
      });
      ui.el(pick,'sv-answer',q.correct.map(i=>optionLabel(q,i)+'. '+q.options[i]).join('、'),'span');
    }
    hint(root,'source','只用于本次练习，原笔记不变。');
  }
  function render(reset=false){
    if(plugin.disposed||!visible)return;
    if(page!=='home'){
      const title=page==='wrong'?'错题本 · '+(namedGroup()?.name||''):'选择答案来源';
      if(!detail){
        detail=new SelectionDialog(title,modal=>{
          modal.contentEl.classList.add('sv-panel','sv-quiz','sv-quiz-detail');
          render(true);
        },modal=>{
          if(modal!==detail)return;
          detail=plugin.detailDialog=null;previous=null;page='home';
          render();
        });
        plugin.detailDialog=detail;detail.open();return;
      }
      const box=detail.contentEl,top=reset?0:root?.scrollTop||0;
      detail.setTitle(title);
      box.replaceChildren();
      root=studyTools(box,api.setIcon).el(box,'sv-list-body');
      ui=studyTools(root,api.setIcon);
      if(page==='wrong')wrongView();else conflictView();
      root.scrollTop=top;return;
    }
    if(!frame||studyDeferRefresh(frame,()=>render()))return;
    const top=frame.querySelector('.sv-group-list')?.scrollTop||0;
    frame.replaceChildren();root=frame;
    ui=studyTools(root,api.setIcon);
    if(plugin.groupsLocked||saveWarning)ui.el(root,'sv-warning','编组暂未保存，请检查文件。');
    if(dataWarning&&dataWarning!==hiddenWarning&&page==='home'){
      if(!warningSource)ui.el(root,'sv-warning',dataWarning);
      else{
        const {path,line}=warningSource,box=ui.el(root,'sv-file-warning');
        const jump=ui.button(box,'sv-action',path.split('/').pop()+' · 第 '+line+' 行',()=>area.locate(path,line),'file-warning');
        jump.title=dataWarning;jump.setAttribute('aria-label',dataWarning);
        ui.symbol(box,'x','关闭格式提示',()=>{hiddenWarning=dataWarning;render()});
      }
    }
    home(top);
  }
  function renderTipsSettings(){
    if(!tipsEl)return;
    tipsEl.replaceChildren();
    if(!known.size)return;
    const tools=studyTools(tipsEl,api.setIcon);
    const restore=tools.button(tipsEl,'sv-text-button sv-pref-reset',preferenceText('恢复提示','Restore tips'),()=>{
      known.clear();persist();renderTipsSettings();
    });
    restore.title=preferenceText('恢复已关闭的选择题提示','Restore dismissed quiz tips');
    restore.setAttribute('aria-label',restore.title);
  }
  function preferences(el,look,tab,t=zh=>zh){
    preferencesEl=el;preferenceText=t;
    const tools=studyTools(el,api.setIcon);
    const section=title=>{
      const box=tools.el(el,'sv-pref-section',null,'section');
      const head=tools.el(box,'sv-group-head');
      tools.el(head,'',title,'h3');
      return {box,head};
    };
    const row=(parent,title,cls='')=>{
      const line=tools.el(parent,'sv-pref-line '+cls);
      tools.el(line,'sv-pref-name',title,'span');
      return tools.el(line,'sv-pref-control');
    };
    const practice=section(t('练习','Practice'));
    tipsEl=tools.el(practice.head,'sv-pref-tools');
    const modeLabel=t('默认练习模式','Default mode'),keyLabel=t('选项快捷键','Answer keys');
    tools.choices(row(practice.box,modeLabel),modeLabel,
      ['order','random','mix'].map((id,i)=>[id,t(modes[id],['In order','Random','Mixed'][i])]),cfg.mode,value=>{cfg.mode=value;persist()});
    tools.choices(row(practice.box,keyLabel),keyLabel,
      Object.keys(layouts).map(key=>[key,key]),cfg.layout||progress?.layout||'1234',value=>{cfg.layout=value;persist()});
    const scope=section(t('题库范围','Question banks'));
    const followLabel=t('定位当前笔记所在组','Find the current note’s group');
    const followBox=tools.el(row(scope.box,followLabel,'sv-pref-switch'),'',null,'input');
    followBox.type='checkbox';followBox.checked=cfg.follow;
    followBox.setAttribute('role','switch');followBox.setAttribute('aria-label',followLabel);
    followBox.onchange=()=>{
      cfg.follow=followBox.checked;if(cfg.follow)follow(w.getActiveFile?.());
      persist();render();
    };
    const source=row(scope.box,t('默认识别','Default sources'),'sv-pref-sources');
    tools.el(source,'sv-pref-value',t('题库/ 下的笔记和以 .题库.md 结尾的文件','Notes in 题库/ and files ending in .题库.md'));
    tools.el(source,'sv-pref-help',t('右键笔记或文件夹可调整范围。','Right-click a note or folder to change its scope.'));
    const rules=Object.entries(plugin.rules);
    if(rules.length){
      const more=tools.el(scope.box,'sv-pref-rules',null,'details');
      const summary=tools.el(more,'',t('自定义范围','Custom sources'),'summary');
      tools.el(summary,'sv-pref-total',String(rules.length),'span');
      for(const [path,include] of rules){
        const item=tools.el(more,'sv-pref-path');
        tools.el(item,'sv-grow',path,'span');tools.el(item,'sv-pref-help',include?t('加入','Included'):t('排除','Excluded'),'span');
      }
    }
    renderTipsSettings();
    return ()=>{if(preferencesEl===el){preferencesEl=null;tipsEl=null}};
  }
  function mount(node){
    frame=root=node;render();
    return ()=>{if(frame===node){frame=null;if(!detail){root=null;ui=null}}};
  }
  on('study-view:change-v1',setVisible);
  on('study-view:query-v1',reply=>{
    if(!plugin.disposed&&typeof reply==='function')reply(visible);
  });
  on('file-open',file=>{
    if(plugin.disposed)return;
    follow(file);
    if(revealGroup!=null&&page==='home')render();
  });
  function inspect(path,text,file){
    const info=inspectQuizNote(text,path);
    if(!plugin.inScope(path)){
      info.summary.unshift(allowed(path)?'未加入选择题范围':'所在目录不参与识别');
      if(file&&allowed(path)&&!plugin.scopeLocked)info.action={label:'加入范围',run:()=>plugin.scope(path,true)};
    }else if(!info.count&&!info.issues.length)info.summary.push('识别题干、连续选项和答案行');
    return info;
  }
  function coverage(){
    const ids=activeIds(),set=summary(ids);
    const entries=[];
    for(const id of ids){
      const b=byId(id);if(!b)continue;
      const x=summary([id]);
      entries.push({path:b.path,label:label(b),number:x.done+' / '+x.total+(x.wrong.length?' · 错 '+x.wrong.length:'')});
    }
    const totals=['已答 '+set.done+' / '+set.total,'错题 '+set.wrong.length];
    if(set.duplicates)totals.push('重复 '+set.duplicates);
    if(set.conflicts.length)totals.push('答案冲突 '+set.conflicts.length);
    return {title:'练习进度',name:namedGroup()?.name||'选择题',text:totals.join(' · '),entries};
  }
  area=joinStudyArea(plugin,api,{
    inspect,coverage,imported:()=>plugin.schedule(0),
    importRules:()=>({includes:path=>plugin.inScope(path)}),
    id:'quiz',order:1,name:(t=zh=>zh)=>t('选择题','Quiz'),visible:()=>visible,toggle,mount,preferences,livePreferences:true
  });
  function chooseScope(){
    if(!visible)toggle();
    if(!banks.length){area.show?.();area.inspect('import');return}
    if(cfg.groups.length>1)area.show?.();
    else editGroup(cfg.groups[0]||null,'notes');
  }
  function launch(){
    const ids=activeIds();
    if(!visible)toggle();
    if(editor||detail)return;
    if(ids.length)practice(ids);
    else if(!ready||!banks.length)start();
    else chooseScope();
  }
  return {
    update,render,resolve,currentRequest,hints,launch,chooseScope,toggle,config:cfg,
    returnToNote:()=>area.returnToNote(),
    get visible(){return visible},
    dispose(){closeEditors();area.dispose();answers.clear();banks=[]}
  };
}
module.exports={studyView,inspectQuizNote};
