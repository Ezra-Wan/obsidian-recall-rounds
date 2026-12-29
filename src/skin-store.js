'use strict';
// Only the vault adapter sees a path. Group names and user filenames are never path components.
const {presets}=require('./skin-presets');
const {allocate}=require('./skin-names');
const {requireThat:must}=require('./skin-input');
const {readBundle,checkedGroups,verifyPixels,pngInfo,asBytes,budget}=require('./skin-file');

const initial=()=>({version:1,next:1,groups:[],selected:'default'});
// Display names may include a generated suffix beyond the author's input limit.
const displayNameLimit=120;
const importId=(n,i)=>'g'+n+'-'+i;
function swatch(style){
  const {surface,quiz,recall}=style.look.colors||{};
  return {name:style.name,surface,quiz,recall};
}
function catalog(text){
  const c=JSON.parse(text);
  must(c?.version===1&&Number.isSafeInteger(c.next)&&c.next>=1&&Array.isArray(c.groups)&&typeof c.selected==='string','CATALOG');
  let previous=0;
  const label=v=>typeof v==='string'&&v.length>0&&v.length<=displayNameLimit;
  for(const group of c.groups){
    must(Number.isSafeInteger(group?.id)&&group.id>previous&&group.id<c.next&&label(group.name),'CATALOG');
    previous=group.id;
    must(Array.isArray(group.styles)&&group.styles.length>0&&group.styles.length<=budget.styles,'CATALOG');
    for(const entry of group.styles){
      must(label(entry?.name)&&[entry.surface,entry.quiz,entry.recall].every(value=>
        value===undefined||typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)),'CATALOG');
    }
  }
  return c;
}

function createSkinStore(vault,manifest,{decode=verifyPixels,onChange=()=>{},onWarning=()=>{}}={}){
  const disk=vault.adapter;
  const base=(manifest.dir||vault.configDir+'/plugins/'+manifest.id)+'/skins';
  const file=base+'/index.json',previous=base+'/index.previous.json',pending=base+'/index.writing.json';
  const groupFile=id=>base+'/group-'+id+'.json';
  let current=initial(),active=null,saved=null,closed=false,locked=false,chain=Promise.resolve();
  function serial(fn){
    const run=chain.then(async()=>{must(!closed,'CLOSED');return fn()});
    chain=run.catch(()=>{});
    return run;
  }
  async function ensureDirectory(){
    must(!locked,'CATALOG');
    if(!await disk.exists(base))await disk.mkdir(base);
  }
  async function readIf(path){return await disk.exists(path)?disk.read(path):null}
  async function discard(path){
    try{if(await disk.exists(path))await disk.remove(path)}catch{/* Unreferenced data must never become an active entry. */}
  }
  async function verifiedWrite(path,text){
    await disk.write(path,text);
    must(await disk.read(path)===text,'WRITE');
  }
  // Each group is immutable. The small catalog is replaced last, after verifying the staged bytes.
  // A failed rename leaves the last good index either in place or under its recovery name.
  async function publish(next,look){
    await ensureDirectory();
    const text=JSON.stringify(next);
    must((await readIf(file))===saved,'CHANGED');
    must(!closed,'CLOSED');
    await verifiedWrite(pending,text);
    must((await readIf(file))===saved,'CHANGED');
    if(saved!==null){
      if(await disk.exists(previous))await disk.remove(previous);
      await disk.rename(file,previous);
    }
    try{
      must(!closed,'CLOSED');
      await disk.rename(pending,file);
    }catch(err){
      if(saved!==null&&!await disk.exists(file)&&await disk.exists(previous))await disk.rename(previous,file);
      throw err;
    }
    current=next;active=look;saved=text;
    await discard(previous);
  }
  // Render only after the transaction. A closing window must not roll back committed copies.
  function refresh(){
    if(closed)return;
    try{onChange(active)}catch{onWarning('APPLY')}
  }
  function find(id){
    for(const group of current.groups){
      const i=group.styles.findIndex((_,i)=>importId(group.id,i)===id);
      if(i>=0)return {group,i};
    }
    return null;
  }
  async function resolve(id){
    if(id==='default')return null;
    const preset=presets.find(x=>x.id===id);
    if(preset)return {style:preset,images:require('./skin-art')};
    const hit=find(id);
    must(hit,'MISSING_ASSET');
    const {group,i}=hit,raw=await readIf(groupFile(group.id));
    must(typeof raw==='string'&&raw.length<=budget.expanded*2,'MISSING_ASSET');
    const {styles,images}=JSON.parse(raw);
    must(images&&typeof images==='object'&&!Array.isArray(images)&&Object.keys(images).length<=budget.items,'DECODE');
    const [valid]=checkedGroups({version:1,groups:[{styles}]},Object.keys(images),'file',displayNameLimit);
    const item=valid.styles[i],copy={};
    must(item&&item.name===group.styles[i].name,'MISSING_ASSET');
    let pixels=0;
    for(const key of item.refs){
      const bytes=asBytes(images[key]),info=pngInfo(bytes);
      pixels+=info.w*info.h;must(pixels<=budget.pixels,'OVER_BUDGET');
      await decode(bytes,info);copy[key]=images[key];
    }
    return {style:item,images:copy};
  }
  function open(){
    return serial(async()=>{
      if(!disk?.exists)return;
      try{
        if(!await disk.exists(file)&&await disk.exists(previous))await disk.rename(previous,file);
        saved=await readIf(file);
        if(saved===null)return;
        current=catalog(saved);
      }catch{
        locked=true;onWarning('CATALOG');return;
      }
      try{
        active=await resolve(current.selected);
      }catch{
        active=null;
        const fallback={...current,selected:'default'};
        try{await publish(fallback,null);onWarning('RESTORED')}
        catch{current=fallback;onWarning('UNSAVED')}
      }
      refresh();
    });
  }
  function choose(id){
    return serial(async()=>{
      if(id===current.selected&&saved===JSON.stringify(current))return;
      if(id==='default'&&saved===null&&!active)return;
      const chosen=await resolve(id);
      await publish({...current,selected:id},chosen);
      refresh();
    });
  }
  function install(bytes){
    return serial(async()=>{
      const data=await readBundle(bytes,decode);
      const groups=allocate(data,current.groups);
      await ensureDirectory();
      const created=[],added=[];
      let id=current.next;
      try{
        for(const [index,g] of groups.entries()){
          while(await disk.exists(groupFile(id)))id++;
          must(Number.isSafeInteger(id+1),'OVER_BUDGET');
          const dest=groupFile(id),styles=g.styles.map(({name,look})=>({name,look}));
          const json=JSON.stringify({styles,images:data[index].images});
          must(json.length<=budget.expanded*2,'OVER_BUDGET');
          created.push(dest);
          await verifiedWrite(dest,json);
          added.push({id:id++,name:g.name,styles:styles.map(swatch)});
        }
        await publish({...current,next:id,groups:current.groups.concat(added)},active);
      }catch(e){
        for(const path of created)await discard(path);
        throw e;
      }
      refresh();
      return added;
    });
  }
  function remove(id){
    return serial(async()=>{
      const groups=current.groups.filter(g=>g.id!==id);
      if(groups.length===current.groups.length)return;
      const reset=find(current.selected)?.group.id===id;
      await publish({...current,groups,selected:reset?'default':current.selected},reset?null:active);
      await discard(groupFile(id));
      refresh();
    });
  }
  return {
    open,choose,install,remove,dispose(){closed=true},
    get active(){return active},get state(){return current},get locked(){return locked},
    selectedGroup(){return find(current.selected)?.group.id}
  };
}
module.exports={createSkinStore,importId};
