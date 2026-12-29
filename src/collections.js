'use strict';
const {active}=require('./engine');
const {stripNumber}=require('./numbering');
const unique=xs=>Array.from(new Set(xs));
const {normalize,answerKey,answerOrder}=require('./question-text');
// A comparison key is never a progress id. Keep the original question in
// the source note, the exercise, snapshots and the answer-source picker.
const signature=(q)=>JSON.stringify([normalize(stripNumber(q.stem)),q.options.map(normalize).sort()]);
const originalKey=q=>JSON.stringify([normalize(q.stem),q.options.map(normalize).sort()]);
const stamp=q=>JSON.stringify([q.options,q.correct]);
const read=(obj,key)=>Object.hasOwn(obj,key)?obj[key]:null;

// Only bank identities and per-group checkboxes are persisted. A missing or
// temporarily malformed note stays a member and never becomes a practice source.
function preferences(raw){
  const cfg={version:1,groups:[{id:'g-main',name:'默认选择题组',ids:[]}],groupRows:true,picks:{},single:null,scopeGroup:'g-main',combined:true,follow:false,mode:'order',layout:null,tips:[]};
  if(raw==null)return cfg;
  const dict=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const ids=a=>Array.isArray(a)&&a.every(v=>typeof v==='string');
  const used=new Set();
  if(!dict(raw)||raw.version!==1||!Array.isArray(raw.groups)||!dict(raw.picks)||
    !Object.entries(raw.picks).every(([id,v])=>/^(?:ungrouped|g-[a-z0-9-]+)$/.test(id)&&ids(v))||
    !raw.groups.every(g=>dict(g)&&typeof g.name==='string'&&g.name.trim()&&ids(g.ids)&&
      typeof g.id==='string'&&/^g-[a-z0-9-]+$/.test(g.id)&&!used.has(g.id)&&used.add(g.id)))throw Error('分组数据无法识别');
  return restoreGroups({...raw,version:1,groups:raw.groups.map(g=>({...g,ids:unique(g.ids)})),
    picks:Object.fromEntries(Object.entries(raw.picks).map(([k,a])=>[k,unique(a)])),
    single:typeof raw.single==='string'?raw.single:null,combined:raw.combined===true,
    scopeGroup:(raw.groupRows===true||raw.combined===true)&&used.has(raw.scopeGroup)?raw.scopeGroup:null,
    follow:raw.follow!==false,mode:['order','random','mix'].includes(raw.mode)?raw.mode:'order',
    layout:['1234','QWER','ASDF'].includes(raw.layout)?raw.layout:null,tips:ids(raw.tips)?raw.tips:[]});
}
// Current groups are the only selectable scopes. A pre-group installation
// may have saved an explicit note or a set of cross-group picks. Preserve
// that selection once, without touching answer ids, sessions or source notes.
function restoreGroups(cfg){
  if(cfg.groupRows===true)return cfg;
  const ids=cfg.combined?unique(Object.values(cfg.picks).flat()):cfg.single?[cfg.single]:[];
  const same=g=>g.ids.length===ids.length&&g.ids.every(id=>ids.includes(id));
  let active=cfg.groups.find(g=>g.id===cfg.scopeGroup);
  if(!active&&ids.length)active=cfg.groups.find(same);
  if(!active&&(ids.length||!cfg.groups.length)){
    const taken=new Set(cfg.groups.map(g=>g.id));
    let id='g-main',n=1;
    while(taken.has(id))id='g-main-'+n++;
    const name=cfg.groups.length?'上次练习':'默认选择题组';
    active={id,name:cfg.groups.some(g=>g.name===name)?nextGroupName(cfg.groups):name,ids};
    cfg.groups.push(active);
  }
  cfg.scopeGroup=active?.id||cfg.groups[0]?.id||null;
  cfg.groupRows=true;
  return cfg;
}
// Name fallback for an imported legacy selection whose label is already taken.
function nextGroupName(groups){
  const names=new Set(groups.map(g=>g.name.trim()));
  const digits='一二三四五六七八九';
  for(let n=1;;n++){
    const ones=digits[n%10-1]||'';
    const number=n<10?ones:n<100?(n<20?'':digits[Math.floor(n/10)-1])+'十'+ones:String(n);
    const name='组'+number;
    if(!names.has(name))return name;
  }
}
function regroup(picks,groups){
  const next={},selected=new Set(Object.values(picks).flat()),kept=new Set();
  const target=new Map();
  for(const {id,ids} of groups){
    const members=new Set(ids);
    for(const key of ids)if(!target.has(key))target.set(key,id);
    next[id]=(picks[id]||[]).filter(k=>members.has(k));
    for(const k of next[id])kept.add(k);
  }
  next.ungrouped=[];
  for(const key of selected)if(!kept.has(key)){
    next[target.get(key)||'ungrouped'].push(key);
  }
  return next;
}

function groupsFor(cfg,banks){
  const available=new Set(banks.map(b=>b.id)),used=new Set();
  const groups=cfg.groups.map(g=>{
    const ids=g.ids.filter(id=>available.has(id));
    for(const id of ids)used.add(id);
    return {...g,ids};
  });
  const spare=banks.filter(b=>!used.has(b.id)).map(b=>b.id);
  if(spare.length)groups.push({id:'ungrouped',name:'未分组',ids:spare});
  return groups;
}
function selection(groups,picks){
  return groups.map(g=>{
    const chosen=new Set(picks[g.id]||[]);
    return {...g,ids:g.ids.filter(id=>chosen.has(id))};
  }).filter(g=>g.ids.length);
}
function checked(picks,group,id,on){
  const next=new Set(picks[group.id]||[]);
  if(id!=null&&!group.ids.includes(id))return picks;
  for(const b of id==null?group.ids:[id]){
    if(on)next.add(b);else next.delete(b);
  }
  return {...picks,[group.id]:[...next]};
}

function progressId(pick,matching,stats){
  if(matching.length<2)return pick.id;
  // First preserve the existing most-recent record for each exact stem.
  // Across printed variants an unresolved mistake, or a past mistake, must
  // remain reachable even if the other copy was answered correctly later.
  const latest=new Map();
  for(const {id,literal} of matching){
    const entry=read(stats,id);
    if(!entry)continue;
    const time=entry.lastAt||0,prior=latest.get(literal);
    if(!prior||time>prior.time||(time===prior.time&&id===pick.id)){
      latest.set(literal,{id,time,priority:active(entry)?2:entry.errors>0?1:0});
    }
  }
  let best;
  for(const candidate of latest.values()){
    if(!best||candidate.priority>best.priority||
       (candidate.priority===best.priority&&candidate.time>best.time))best=candidate;
  }
  return best?.id??pick.id;
}
// A correction normally keeps the same ID. When conflicting copies coexist,
// match the original history by answer, never by the order of the files.
function sourceHistory(byKey,sessions){
  const first=new Map(),disputed=new Set(),prior=new Map(),queued=new Set();
  for(const rows of byKey.values())for(const e of rows){
    if(first.has(e.id)&&first.get(e.id)!==e.answer)disputed.add(e.id);
    first.set(e.id,e.answer);
    e.order=answerOrder(e.q);
    e.variant='answer:'+JSON.stringify([e.id,e.order]);
  }
  // Older records lack answerOrder. Use snapshots only if they agree.
  function witness(id,q){
    if(!disputed.has(id)||!Array.isArray(q?.options)||!Array.isArray(q.correct)||
       !q.options.every(s=>typeof s==='string')||!q.correct.every(i=>Number.isInteger(i)&&i>=0&&i<q.options.length))return;
    const order=answerOrder(q);
    prior.set(id,!prior.has(id)||prior.get(id)===order?order:null);
  }
  for(const run of Object.values(sessions||{})){
    if(!Array.isArray(run?.round?.queue))continue;
    for(const id of run.round.queue)if(typeof id==='string'&&id.startsWith('answer:'))queued.add(id);
    if(!disputed.size)continue;
    for(const page of Array.isArray(run.pages)?run.pages:[])witness(page?.q?.id,page?.q);
    if(disputed.has(run.round.current)&&run.view&&(run.selected?.length||run.unknown||run.result)){
      try{
        const [options,correct]=JSON.parse(run.view);
        witness(run.round.current,{options,correct});
      }catch{/* An invalid view cannot identify a source. */}
    }
  }
  return (e,stats)=>{
    if(queued.has(e.variant)||read(stats,e.variant))return {...e,id:e.variant};
    if(!disputed.has(e.id))return e;
    const original=read(stats,e.id)?.answerOrder??prior.get(e.id);
    return original===e.order?e:{...e,id:e.variant};
  };
}

// Index once per library refresh. Options are matched by content, so reordering
// a list cannot turn "B" in one note and "A" in another into a false conflict.
function catalog(banks,sessions){
  const byId=new Map(),byKey=new Map(),owners=new Map();
  for(const bank of banks){
    const list=[];
    byId.set(bank.id,{bank,list});
    for(const q of bank.questions){
      const key=signature(q),answer=answerKey(q);
      const entry={key,q,answer,bank,literal:normalize(q.stem),token:JSON.stringify([bank.id,q.id,answer,stamp(q)])};
      list.push(entry);
      if(!byKey.has(key))byKey.set(key,[]);
      byKey.get(key).push(entry);
      if(!owners.has(q.id))owners.set(q.id,entry);
    }
  }
  // Distinct content with the same hand-authored id must not overwrite a
  // different question in the same combined round.
  for(const entries of byKey.values())for(const e of entries){
    const first=owners.get(e.q.id);
    e.id=first.key===e.key&&first.literal===e.literal?e.q.id:
      'distinct:'+JSON.stringify([e.bank.id,e.q.id,originalKey(e.q)]);
  }
  const bind=sourceHistory(byKey,sessions);
  function join(ids,stats={},decisions=new Map()){
    const members=unique(ids).map(id=>byId.get(id)).filter(Boolean);
    const rows=new Map(),duplicates=new Set();
    for(const {list} of members)for(const source of list){
      let row=rows.get(source.key);
      if(!row){row={key:source.key,sources:[]};rows.set(row.key,row)}
      else duplicates.add(row.key);
      row.sources.push(bind(source,stats));
    }
    const questions=[],conflicts=[],wrong=[];
    // Runtime only. These maps are never serialized with practice data.
    const aliases=new Map(),views=new Map(),excluded=new Set();
    let done=0;
    for(const row of rows.values()){
      const answers=new Set(row.sources.map(e=>e.answer));
      const chosen=decisions.get(row.key);
      const pick=row.sources.find(e=>e.token===chosen)||row.sources[0];
      const conflict=answers.size>1&&!row.sources.some(e=>e.token===chosen);
      // Preserve the old (literal-stem) lookup for a single bank. A newly
      // recognized numbered copy outside the selection cannot take over
      // that bank's history. Never transfer credit to a different answer.
      let matching=byKey.get(row.key);
      if(matching.length>1){
        const literals=new Set(row.sources.filter(s=>s.answer===pick.answer).map(s=>s.literal));
        matching=matching.filter(s=>s.answer===pick.answer&&literals.has(s.literal)).map(e=>bind(e,stats));
      }
      const id=progressId(pick,matching,stats);
      if(matching.length>1){
        const layouts=new Set();
        for(const a of matching){
          if(a.id!==id)aliases.set(a.id,id);
          layouts.add(stamp(a.q));
        }
        if(layouts.size>1)views.set(id,layouts);
      }
      if(!conflict&&answers.size>1){
        for(const a of row.sources)if(a.answer!==pick.answer&&a.id!==id&&!aliases.has(a.id))excluded.add(a.id);
      }
      const state=conflict?undefined:read(stats,id);
      row.question=pick.q.id===id?pick.q:{...pick.q,id};
      row.active=active(state);
      if(state?.attempts>0)done++;
      if(row.active)wrong.push(row.question);
      if(conflict)conflicts.push(row);
      questions.push(row.question);
    }
    const key=members.length===1?members[0].bank.id:'collection:'+JSON.stringify(members.map(x=>x.bank.id).sort());
    return {id:key,questions,conflicts,done,wrong,duplicates:duplicates.size,total:questions.length,
      merge:{aliases,views,excluded},
      name:members.length===1?members[0].bank.name:'已选 '+members.length+(members.some(m=>!m.bank.path)?' 项':' 篇笔记'),missing:members.length!==unique(ids).length};
  }
  return {join,byId};
}
module.exports={unique,signature,answerKey,preferences,nextGroupName,regroup,groupsFor,selection,checked,catalog};
