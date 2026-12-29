'use strict';
// One registry per Obsidian workspace, even when both independent bundles are loaded.
const KEY=Symbol.for('rounds.skin-registry.v1');
const REQUEST='rounds:skins:v1',READY='rounds:skins-ready:v1';
const PREF='rounds:skin:v1';
const valid=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*$/i.test(id)&&id.length<=96;
const empty=Object.freeze({});
const native=Object.freeze({api:1,id:'default',name:'Default',views:empty,bindings:empty,variables:empty,css:''});
function createRegistry(app){
  const registered=new Map([['default',native]]);
  const listeners=new Set();
  let wanted='default';
  try{
    const saved=app.loadLocalStorage?app.loadLocalStorage(PREF):
      globalThis.localStorage?.getItem(app.vault.getName()+':'+PREF);
    if(valid(saved))wanted=saved;
  }catch{/* Preferences can be unavailable during startup. */}
  const current=()=>registered.get(wanted)||native;
  function publish(){
    // One faulty subscriber must not prevent reverting the other surfaces.
    for(const notify of [...listeners]){
      try{notify(current().id)}catch(error){console.error('Rounds view failed to refresh',error)}
    }
  }
  function select(id){
    if(!registered.has(id))return false;
    if(id===wanted)return true;
    wanted=id;
    try{
      if(app.saveLocalStorage)app.saveLocalStorage(PREF,id);
      else globalThis.localStorage?.setItem(app.vault.getName()+':'+PREF,id);
    }catch{/* Still allow switching skins for this window. */}
    publish();
    return true;
  }
  function registerSkin(input){
    if(!input||input.api!=null&&input.api!==1||!valid(input.id)||input.id==='default')throw Error('Invalid Rounds skin id or API version');
    const {id}=input;
    if(registered.has(id))throw Error('Duplicate Rounds skin: '+id);
    const views={},bindings={},variables={};
    // An absent view inherits the application. An empty template stays empty.
    for(const role of ['quiz','learn','recall']){
      const view=input.views?.[role];
      if(typeof view==='string'||typeof view==='function')views[role]=view;
      bindings[role]=Object.freeze({...input.bindings?.[role]});
    }
    for(const [key,val] of Object.entries(input.variables||{})){
      if(/^--rr-[a-z0-9-]+$/.test(key)&&typeof val==='string')variables[key]=val;
    }
    const name=typeof input.name==='string'&&input.name.trim()?input.name.trim():id;
    const skin=Object.freeze({id,name,api:1,views:Object.freeze(views),bindings:Object.freeze(bindings),
      variables:Object.freeze(variables),css:typeof input.css==='string'?input.css:''});
    registered.set(id,skin);
    publish();
    return ()=>{
      if(registered.get(id)!==skin)return;
      registered.delete(id);
      // Retain the choice while a provider reloads. Explicit Reset clears it.
      publish();
    };
  }
  const api=Object.freeze({
    version:1,registerSkin,select,reset:()=>select('default'),
    list:()=>Array.from(registered.values(),({id,name})=>({id,name})),
    active:()=>current().id,
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
  });
  return {api,current,dispose:()=>{listeners.clear();registered.clear()}};
}
function acquireSkins(app){
  const w=app.workspace||app;
  if(!w[KEY]){
    const store=createRegistry(app);
    const slot={...store,users:0};
    Object.defineProperty(w,KEY,{value:slot,configurable:true});
    slot.answer=receive=>{if(typeof receive==='function')receive(slot.api)};
    slot.event=w.on?.(REQUEST,slot.answer);
    w.trigger?.(READY,slot.api);
  }
  const slot=w[KEY];
  slot.users++;
  let done=false;
  return {api:slot.api,current:slot.current,release(){
    if(done)return;
    done=true;
    if(--slot.users)return;
    if(slot.event&&w.offref)w.offref(slot.event);
    else w.off?.(REQUEST,slot.answer);
    slot.dispose();
    if(w[KEY]===slot)delete w[KEY];
  }};
}
module.exports={createRegistry,acquireSkins};
