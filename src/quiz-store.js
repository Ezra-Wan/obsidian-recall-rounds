'use strict';
const {preferences}=require('./collections');
const {allowed}=require('./scope');

const files=['data.json','study-groups.json','study-scope.json','question-index.json'];
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const isProgress=v=>isObject(v)&&v.version===1&&isObject(v.stats)&&isObject(v.sessions);
const isScope=v=>isObject(v)&&v.version===1&&isObject(v.rules)&&Object.values(v.rules).every(b=>typeof b==='boolean');
const pending=new WeakMap();

function jsonFile(adapter,path){
  return {
    async load(){return await adapter.exists(path)?JSON.parse(await adapter.read(path)):null},
    async save(data){await adapter.write(path,JSON.stringify(data))}
  };
}
function validateLegacy(name,text){
  const value=JSON.parse(text);
  if(!isObject(value))throw Error(name);
  if(name==='study-groups.json')preferences(value);
  if(name==='data.json'&&!isProgress(value))throw Error(name);
  if(name==='study-scope.json'&&!isScope(value))throw Error(name);
  if(name==='question-index.json'){
    const bank=v=>isObject(v)&&typeof v.id==='string'&&typeof v.path==='string'&&allowed(v.path)&&/\.md$/i.test(v.path);
    if(value.version!==1||!Array.isArray(value.entries)||
      !value.entries.every(v=>bank(v)&&Array.isArray(v.questions)&&v.questions.every(isObject))||
      (value.inactive!=null&&(!Array.isArray(value.inactive)||!value.inactive.every(bank))))throw Error(name);
  }
}

// Recall's own data.json is never a target. The directory is the import marker.
// Read, validate and verify the complete set before making it visible to Quiz.
async function prepare(adapter,dir,legacy){
  const dest=dir+'/quiz';
  if(await adapter.exists(dest))return dest;
  const entries=[];
  for(const name of files){
    const source=legacy+'/'+name;
    if(!(await adapter.exists(source)))continue;
    const text=await adapter.read(source);
    validateLegacy(name,text);
    entries.push({name,text});
  }
  if(!entries.length){
    if(!(await adapter.exists(dest)))await adapter.mkdir(dest);
    return dest;
  }
  const stage=dir+'/quiz-import-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  await adapter.mkdir(stage);
  try{
    for(const {name,text} of entries){
      await adapter.write(stage+'/'+name,text);
      if(await adapter.read(stage+'/'+name)!==text)throw Error('Import verification failed');
    }
    for(const name of files){
      const source=legacy+'/'+name;
      const original=entries.find(e=>e.name===name);
      if(original?await adapter.read(source)!==original.text:await adapter.exists(source))throw Error('Quiz changed during import');
    }
    if(await adapter.exists(dest))throw Error('Quiz directory already created');
    await adapter.rename(stage,dest);
    return dest;
  }catch(error){
    // Clean only files in the staging directory created by this attempt.
    for(const {name} of entries){
      try{if(await adapter.exists(stage+'/'+name))await adapter.remove(stage+'/'+name)}catch{}
    }
    try{await adapter.rmdir(stage,false)}catch{}
    throw error;
  }
}
function prepareQuizDirectory(app,manifest){
  const {adapter,configDir}=app.vault;
  const dir=manifest.dir||configDir+'/plugins/'+manifest.id;
  if(!pending.has(adapter)){
    const task=prepare(adapter,dir,configDir+'/plugins/yiji-practice').finally(()=>pending.delete(adapter));
    pending.set(adapter,task);
  }
  return pending.get(adapter);
}
module.exports={isProgress,isScope,jsonFile,prepareQuizDirectory};
