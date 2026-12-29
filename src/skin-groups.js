'use strict';
const {renderSkin,unmountSkin,decorate}=require('./skin-renderer');
const ACTIONS=Symbol.for('rounds.groups.actions.v1');
const UPDATE=Symbol.for('rounds.groups.refresh.v1');

// The group controls own the actions. Skins only get counts, titles and opaque group ids.
function groupModel(sections){
  const refs=new Map();
  const value=sections.map(({kind,head,rows})=>{
    const filtered=head.filtered();
    const groups=rows.map(({group,done,total,quantity,solid,enabled})=>({
      id:group.id,name:group.name,total,
      numerator:quantity??done,denominator:quantity==null?' / '+total:'',
      progress:solid?1:total?done/total:0,enabled:enabled??!!total
    }));
    refs.set(kind,{head,rows});
    return {kind,filtered,normalName:head.labels[0],savedName:head.labels[1],ready:head.ready(),groups};
  });
  function run(name,arg){
    const entry=refs.get(arg?.kind);
    if(!entry)return false;
    const {head,rows}=entry;
    if(name==='all'||name==='saved'){head.select(name==='saved'?1:0);return true}
    if(name==='create'&&head.ready()){head.create();return true}
    const target=rows.find(x=>x.group.id===arg.id);
    if(!target)return false;
    if(name==='edit')target.edit();
    else if(name==='details')target.details.open();
    else if(name==='remove')target.remove();
    else if(name==='start'&&(target.enabled??!!target.total))target.go();
    else return false;
    return true;
  }
  return {sections:value,run};
}
function attachGroupSkin(view,skins,title,tools){
  const host=view.contentEl,doc=host.ownerDocument;
  let layer,closed=false,queued=false;
  function restore(){
    unmountSkin(layer);
    layer?.remove();layer=null;
    view.body?.classList.remove('rr-custom-groups');
  }
  function draw(){
    queued=false;
    if(closed||!view.body)return;
    const skin=skins.current();
    decorate(host,skin,'learn');
    // Keep the native installer, conflict resolution, failures and confirmations available.
    if(view.route||skin.views.learn==null||view.body.querySelector?.('.sv-warning,.xr-pref-error,.xr-lost-row'))return restore();
    const info=[];
    const members=[...view.childrenByPart].sort(([a],[b])=>a.order-b.order);
    for(const [part,{node}] of members){
      const head=node.querySelector?.('[data-rounds-part="filters"]')?.[ACTIONS];
      if(!head)return restore();
      const rows=Array.from(node.querySelectorAll('[data-rounds-part="group"]'),n=>n[ACTIONS]).filter(Boolean);
      info.push({kind:part.id,head,rows});
    }
    if(!info.length)return restore();
    const model=groupModel(info);
    if(!layer){
      layer=doc.createElement('div');
      layer.className='rr-groups';
      view.body.appendChild(layer);
    }
    const ok=renderSkin(layer,skin,'learn',{title:title(),sections:model.sections},(name,arg,node)=>{
      if(Object.hasOwn(tools,name)){tools[name](node);return true}
      return model.run(name,arg);
    });
    if(ok)view.body.classList.add('rr-custom-groups');
    else restore();
  }
  function update(){
    if(queued||closed)return;
    queued=true;
    queueMicrotask(draw);
  }
  host[UPDATE]=update;
  const unsubscribe=skins.api.subscribe(update);
  update();
  return {update,dispose(){
    closed=true;unsubscribe();restore();
    if(host[UPDATE]===update)delete host[UPDATE];
  }};
}
module.exports={attachGroupSkin,groupModel};
