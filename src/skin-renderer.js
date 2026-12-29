'use strict';
// Registered providers are installed plugins. Never scan vault notes for executable skin code.
const all=(selector,root)=>Array.from(root.querySelectorAll(selector));
const used=Symbol.for('rounds.skin-variables.v1'),mounted=Symbol.for('rounds.skin-mount.v1');
const tags=new Set('header footer div section article aside figure figcaption nav main h1 h2 h3 h4 h5 h6 address ul ol li span b i em u small strong sup sub s p mark abbr cite blockquote time code pre br hr button details summary kbd samp label output meter progress dl dt dd table thead tbody th tr td svg g path line circle ellipse rect polygon polyline title'.split(' '));
const attrs=new Set('class id title lang dir role style open type viewbox width height fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray fill-rule opacity transform d x y x1 y1 x2 y2 points cx cy r rx ry'.split(' '));
function staticMarkup(doc,html,bindings){
  const tpl=doc.createElement('template');
  tpl.innerHTML=html;
  for(const element of all('*',tpl.content)){
    if(!tags.has(element.localName.toLowerCase())){element.remove();continue}
    for(const a of [...element.attributes]){
      const k=a.name.toLowerCase();
      if(!attrs.has(k)&&!k.startsWith('data-')&&!k.startsWith('aria-'))element.removeAttribute(a.name);
    }
    if(element.localName==='button')element.type='button';
    if(element.localName==='details')element.removeAttribute('name');
  }
  if(bindings){
    for(const [selector,action] of Object.entries(bindings)){
      if(typeof action!=='string')continue;
      try{for(const e of all(selector,tpl.content))e.dataset.action=action}catch{/* an unused selector does not block the skin */}
    }
  }
  return tpl;
}

function snapshot(value){
  if(value===null||typeof value!=='object')return value;
  return Object.freeze(Array.isArray(value)?value.map(snapshot):
    Object.fromEntries(Object.entries(value).map(([k,v])=>[k,snapshot(v)])));
}
function decorate(root,skin,role){
  if(!root)return;
  root.setAttribute?.('data-rounds-view',role);
  root.setAttribute?.('data-rounds-skin',skin?.id||'default');
  const vars=skin?.variables||{};
  for(const name of root[used]||[])if(!(name in vars))root.style?.removeProperty?.(name);
  for(const [name,value] of Object.entries(vars))root.style?.setProperty?.(name,value);
  root[used]=Object.keys(vars);
}
function bindTemplate(root,state,dispatch,field){
  function fill(el,values){
    for(const node of all('[data-field]',el)){
      const k=node.dataset.field;
      if(!Object.hasOwn(values,k)||typeof values[k]==='object'&&values[k]!==null)continue;
      if(!field?.(node,k,values))node.textContent=values[k]??'';
    }
    for(const elTrack of all('[data-part=fill]',el)){
      if(Number.isFinite(values.progress))elTrack.style.width=100*values.progress+'%';
    }
  }
  function repeat(el,key,rows,render){
    for(const stub of all('[data-repeat="'+key+'"]',el)){
      const fragment=el.ownerDocument.createDocumentFragment();
      for(const item of rows||[]){
        const row=stub.cloneNode(true);
        row.removeAttribute('data-repeat');
        fill(row,item);render(row,item);fragment.append(row);
      }
      stub.replaceWith(fragment);
    }
  }
  const action=(node,name,arg,pressed,disabled)=>{
    if(pressed!=null)node.setAttribute('aria-pressed',String(pressed));
    if(node.localName==='button')node.disabled=!!disabled;
    else {
      node.setAttribute('role','button');
      node.tabIndex=disabled?-1:0;
      node.setAttribute('aria-disabled',String(!!disabled));
      node.onkeydown=e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(!e.repeat)node.click()}
      };
    }
    node.onclick=e=>{e.preventDefault();e.stopPropagation();if(!disabled)dispatch(name,arg,node)};
  };
  function controls(el,commands){
    for(const node of [el,...all('[data-action]',el)]){
      const key=node.dataset?.action;
      if(key&&Object.hasOwn(commands,key))action(node,key,...commands[key]);
    }
  }
  fill(root,state);
  repeat(root,'choice',state.choices,(node,opt)=>{
    node.dataset.state=opt.state;
    controls(node,{choice:[opt.index,opt.selected,!state.live||state.graded]});
  });
  repeat(root,'section',state.sections,(node,part)=>{
    node.dataset.kind=part.kind;
    node.dataset.filtered=String(part.filtered);
    const ref={kind:part.kind};
    controls(node,{all:[ref,!part.filtered],saved:[ref,part.filtered],create:[ref,null,!part.ready]});
    repeat(node,'group',part.groups,(row,g)=>{
      const id={kind:part.kind,id:g.id};
      controls(row,{edit:[id],start:[id,null,!g.enabled],details:[id],remove:[id]});
    });
  });
  for(const n of all('[data-part=solution]',root))n.hidden=!state.solution;
  for(const n of all('[data-part=result]',root))n.hidden=!state.graded;
  const commands={
    confirm:[null,null,!state.canConfirm],unknown:[null,state.unknown,!state.live||state.graded],
    prev:[null,null,!state.canPrev],next:[null,null,!state.canNext],home:[null,null,!state.browsing],
    wrong:[null,state.wrongOnly],order:[null,state.mode==='order'],random:[null,state.mode==='random'],mix:[null,state.mode==='mix'],
    star:[null,state.star,state.skipped],skip:[null,state.skipped,!state.canSkip],note:[null,null,state.skipped],
    keys:[],mode:[],restart:[null,null,state.status!=='summary'||!state.total],close:[],settings:[],move:[],fold:[],import:[]
  };
  for(let i=1;i<=3;i++)commands['mark'+i]=[null,state.level>=i,state.skipped];
  controls(root,commands);
}
function unmountSkin(host){
  const clean=host?.[mounted];
  if(clean){delete host[mounted];clean()}
}
// The host owns persistence. The renderer only receives a value snapshot and scoped actions.
function renderSkin(host,skin,role,value,run,field){
  unmountSkin(host);
  decorate(host,skin,role);
  const view=skin?.views?.[role],doc=host?.ownerDocument;
  if(view==null||!doc)return false;
  const panel=doc.createElement(role==='recall'?'span':'div');
  if(!panel.attachShadow)return false;
  panel.className='rr-custom-view';
  let stopped=false,dispose;
  const release=()=>{
    if(stopped)return;
    stopped=true;
    try{if(typeof dispose==='function')dispose()}catch(e){console.error('Rounds skin cleanup failed',e)}
    panel.remove();
  };
  const dispatch=(name,arg,node)=>{
    if(stopped||host[mounted]!==release||panel.isConnected===false)return false;
    return run(name,arg,node);
  };
  try{
    const shadow=panel.attachShadow({mode:'open'});
    const css=doc.createElement('style'),root=doc.createElement(role==='recall'?'span':'div');
    css.textContent=':host{display:block;min-width:0}*{box-sizing:border-box}button{font:inherit;color:inherit;cursor:pointer}button:disabled{cursor:default}'+
      (role==='recall'?':host{display:inline-flex}':'')+skin.css+
      '\n[hidden]{display:none!important}@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}';
    Object.assign(root.dataset,{view:role,api:'1',skin:skin.id});
    for(const key of ['mode','status','result','wrongOnly','skipped','level','graded'])if(value[key]!=null)root.dataset[key==='status'?'state':key]=String(value[key]);
    shadow.append(css,root);
    host.appendChild(panel);
    host[mounted]=release;
    const state=snapshot(value);
    if(typeof view==='function')dispose=view({root,state,dispatch});
    else{
      const markup=staticMarkup(doc,view,skin.bindings[role]);
      root.appendChild(markup.content);
      bindTemplate(root,state,dispatch,field);
    }
    return true;
  }catch(error){
    unmountSkin(host);
    console.error('Rounds skin failed, restoring '+role,error);
    return false;
  }
}
module.exports={renderSkin,unmountSkin,decorate,snapshot};
