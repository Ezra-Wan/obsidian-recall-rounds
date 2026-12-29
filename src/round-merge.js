'use strict';
const {normalize}=require('./question-text');

// Translate only a saved run that actually contains a known duplicate.
// Other edits (deleted questions, new cards, changed answers) still use the
// regular session validation. No grading, timing or stats writes happen here.
function resumeMerged(saved,byId,merge){
  const old=saved?.round;
  if(!merge||!Array.isArray(old?.queue))return saved;
  const {aliases,views,excluded}=merge;
  const remap=id=>aliases.get(id)??id;
  const current=remap(old.current);
  const target=byId.get(current);
  const layout=target&&JSON.stringify([target.options,target.correct]);
  const permuted=layout&&layout!==saved.view&&views.get(current)?.has(saved.view);
  if(!permuted&&!old.queue.some(id=>aliases.has(id)||excluded.has(id)))return saved;

  // The first occurrence in the old queue owns the position. Earlier
  // attempts are never collapsed. Their text and choices stay as submitted.
  const order=new Set(),indices=[0];
  for(const id of old.queue){
    if(!excluded.has(id))order.add(remap(id));
    indices.push(order.size);
  }
  const queue=[...order],done=indices[old.done]??0;
  const answered=!!(saved.result||saved.unknown||saved.selected?.length);
  const keep=!!target&&!excluded.has(old.current)&&(old.extra||queue[done]===current||answered);
  const extra=!!(keep&&(old.extra||queue[done]!==current));
  const round={...old,queue,done,total:queue.length,extra,current:keep?current:queue[done]??null};
  if(old.recent)round.recent=old.recent.filter(id=>!excluded.has(id)).map(remap);
  if(old.insertions||extra){
    round.insertions={};
    for(const [key,count] of Object.entries(old.insertions||{})){
      const id=key.slice(1);
      if(excluded.has(id))continue;
      const k='$'+remap(id);
      round.insertions[k]=(round.insertions[k]||0)+count;
    }
  }
  for(const key of ['lastInsert','nextWrong','nextMix']){
    if(Number.isFinite(old[key]))round[key]=Math.max(0,old[key]-(old.done-done));
  }
  const run={...saved,round,selected:[...(saved.selected||[])],
    pages:(saved.pages||[]).map(p=>{
      const index=indices[p.index]??p.index;
      return index===p.index?p:{...p,index:Math.max(1,index)};
    })};
  if(!keep){
    // The redundant slot was still untouched, or this source was rejected
    // in the conflict picker. Never apply that selection to the next prompt.
    run.selected=[];run.unknown=false;run.result=null;run.view=null;
  }else if(permuted){
    // Only rebind a draft if BOTH layouts are present in the same
    // answer-equivalent group, never after an arbitrary source edit.
    const [options]=JSON.parse(saved.view);
    const from=options.map(normalize),to=target.options.map(normalize);
    if(new Set(to).size===to.length&&from.every(s=>to.includes(s))){
      run.selected=run.selected.map(i=>to.indexOf(from[i]));
      if(run.selected.some(i=>i<0))run.selected=[];
      run.view=layout;
    }
  }
  return run;
}

module.exports={resumeMerged};
