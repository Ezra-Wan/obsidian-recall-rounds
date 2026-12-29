'use strict';
const {createRound, advance, toggle, isCorrect, active, record} = require('./engine');

const {observe}=require('./latency');
const {resumeMerged}=require('./round-merge');
const {answerOrder}=require('./question-text');
const layouts = {
  '1234': '12345',
  QWER: 'QWERT',
  ASDF: 'ASDFG',
};
const modes = {order:'顺序', random:'随机', mix:'混合', wrong:'错题本', history:'旧账'};
const orders = ['order','random','mix'];
const code = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','B','A','B','A'];
function keyset(layout, n) {
  const row = Object.hasOwn(layouts,layout) ? layouts[layout] : layouts['1234'];
  // The fifth key means "unknown" only when there is no fifth choice.
  // Never shift that action onto a key one might press for a later option.
  return {keys:row.slice(0,n), unknown:n<row.length?row.at(-1):null};
}
function secret(buffer, key) {
  const seq = [...buffer, key].slice(-code.length);
  return {seq, match:seq.join('|')===code.join('|')};
}
// An append-only edit must not reset an existing draft, change an already
// shuffled order or grade a submitted page twice. Fresh rounds use the full
// current bank. Wrong/history modes continue to use their own eligibility.
function extendRound(saved,ids,mode){
  const round=saved?.round,queue=round?.queue;
  if(mode==='wrong'||mode==='history'||!Array.isArray(queue)||queue.length>=ids.length)return saved;
  const known=new Set(queue);
  const added=ids.filter(id=>!known.has(id));
  if(known.size!==queue.length||added.length+queue.length!==ids.length)return saved;
  if(!round.current&&round.done!==queue.length)return saved;
  const tail=mode==='order'?added:createRound(added,mode).queue;
  const next={...round,queue:[...queue,...tail],total:ids.length};
  if(round.current)return {...saved,round:next};
  next.current=tail[0];next.extra=false;
  return {...saved,round:next,selected:[],unknown:false,result:null,view:null};
}

function practice(banks, data) {
  if (!banks.length) throw Error('没有可读的题库');
  if (data != null && (data.version !== 1 || !data.stats || !data.sessions)) {
    throw Error('存档格式不兼容，已停止写入。');
  }
  const state = data || {version:1, stats:{}, sessions:{}, layout:'1234'};
  if (!Object.hasOwn(layouts,state.layout)) state.layout='1234';
  const bankMap = new Map(banks.map(b => [b.id,b]));
  state.models ||= {};
  let bank, byId, mode, run, resumed;
  // Negative offsets address submitted attempts. Positive offsets look ahead
  // in the main queue. This cursor is local, never part of the saved round.
  let offset=0;
  function open(id, wanted, restart=false, order=state.order) {
    offset=0;
    bank = bankMap.get(id) || banks[0];
    byId = new Map(bank.questions.map(q=>[q.id,q]));
    const ids = Array.from(byId.keys());
    mode = Object.hasOwn(modes,wanted) ? wanted : 'order';
    state.bank=bank.id;
    // History is intentionally a transient view, never the default on reopen.
    if(mode!=='history'){
      state.mode=mode;
      state.order=orders.includes(mode)?mode:orders.includes(order)?order:'order';
    }
    // Keep the original /wrong slot for existing sequential reviews.
    const suffix=mode==='wrong'&&state.order!=='order'?'-' + state.order:'';
    const slot = bank.id + '/' + mode + suffix;
    const saved=state.sessions[slot];
    let previous=restart?saved:resumeMerged(saved,byId,bank.merge);
    if(previous!==saved){
      // Keep one original per affected bank/mode in the existing save. Like
      // other changes this is persisted only when the user next acts.
      state.beforeMerge??={};
      if(!Object.hasOwn(state.beforeMerge,slot))state.beforeMerge[slot]=saved;
    }
    if(!restart)previous=extendRound(previous,ids,mode);
    const queue = previous?.round?.queue;
    const review=mode==='wrong'||mode==='history';
    const valid=Array.isArray(queue) && queue.every(k=>byId.has(k)) &&
      (review || queue.length===ids.length) &&
      (!previous.round.current || byId.has(previous.round.current));
    const eligible = key => mode==='wrong' ? active(state.stats[key]) : state.stats[key]?.errors>0;
    const outdated=review && valid && (!previous.round.current ||
      (!previous.result && !eligible(previous.round.current)) ||
      ids.some(k=>eligible(k) && !queue.includes(k)));
    resumed=!restart && valid && !outdated;
    if (!resumed) {
      run={round:createRound(ids,mode,state.stats,Math.random,state.order),selected:[],unknown:false,result:null,correct:0,seen:0};
      state.sessions[slot]=run;
    } else {
      run=previous;
      state.sessions[slot]=run;
    }
    run.pages ||= [];
    if(run.round.current){
      const view=signature(current());
      if(run.view && run.view!==view){run.selected=[];run.unknown=false;if(run.result){advance(run.round,state.stats);run.result=null}}
      run.view=signature(current());
      // An older save only knows the selection on its last unadvanced result.
      if(run.result && !run.pages.length) remember(current());
    }
    return run;
  }
  open(state.bank, state.mode==='history' ? 'order' : state.mode);
  function signature(q){return q?JSON.stringify([q.options,q.correct]):null}
  function current(){return byId.get(run.round.current)}
  function mainIndex(){return run.round.done + Number(!!run.round.current && !run.round.extra)}
  function copyQuestion(q){return {...q,options:[...q.options],correct:[...q.correct]}}
  function remember(q){
    run.pages.push({
      q:copyQuestion(q),
      selected:[...run.selected],unknown:run.unknown,result:run.result,
      index:mainIndex(),extra:run.round.extra
    });
  }
  function neighbor(direction) {
    const {queue}=run.round;
    const base=mainIndex();
    let next=offset+direction;
    // A question can leave the wrong-answer queue through another mode.
    while(mode==='wrong' && next>0 && base+next<=queue.length &&
          !active(state.stats[queue[base+next-1]])) next+=direction;
    return next;
  }
  function page(){
    // A submitted question remains live until the next advance.
    const past=run.pages.length-Number(!!run.result);
    const canPrev=offset > -past;
    if(offset<0 || run.result){
      const attempt=run.pages[past+offset];
      return {...attempt,q:copyQuestion(attempt.q),selected:[...attempt.selected],
        kind:offset<0?'past':'live',canPrev,canNext:true};
    }
    const base=mainIndex();
    const canNext=base+neighbor(1)<=run.round.queue.length;
    if(offset>0){
      const index=base+offset;
      const q=byId.get(run.round.queue[index-1]);
      return {kind:'future',q:{...q,options:[...q.options],correct:[],explanation:''},index,extra:false,
        selected:[],unknown:false,result:null,canPrev,canNext};
    }
    const q=current();
    return {kind:q?'live':'summary',q,index:base,extra:run.round.extra,
      selected:run.selected,unknown:run.unknown,result:null,canPrev,canNext:!!q && canNext};
  }
  function browse(direction){
    if(direction!==-1 && direction!==1) return false;
    const view=page();
    if(direction<0 ? !view.canPrev : !view.canNext) return false;
    if(!offset && direction===1 && run.result) return confirm();
    offset=neighbor(direction);
    return true;
  }
  function home(){
    const moved=offset!==0;
    offset=0;
    return moved;
  }
  function choose(index) {
    const q=current();
    if (offset || !q || run.result) return;
    if (index===-1) {
      run.selected=[]; run.unknown=!run.unknown;
    } else if(Number.isInteger(index) && index>=0 && index<q.options.length) {
      run.unknown=false;
      run.selected=toggle(run.selected,index,q.multiple);
    }
  }
  function confirm(elapsedMs=null) {
    const q=current();
    if (offset || !q) return false;
    if(run.result) {
      advance(run.round,state.stats);
      while(mode==='wrong' && run.round.current && !active(state.stats[run.round.current])) {
        advance(run.round,state.stats);
      }
      run.selected=[]; run.unknown=false; run.result=null; resumed=false;
      run.view=signature(current());
      return true;
    }
    if(!run.unknown && !run.selected.length)return false;
    run.result=run.unknown?'unknown':isCorrect(run.selected,q.correct)?'correct':'wrong';
    const timing=observe(state.models,q,elapsedMs,run.result);
    const previous=state.stats[q.id];
    const slow=timing.learned ? timing.slow : !!previous?.slow && run.result==='correct';
    const entry=record(state.stats,q.id,run.result,{slow,nowMs:Date.now()});
    entry.answerOrder=answerOrder(q);
    remember(q);
    run.seen++;
    if(run.result==='correct') run.correct++;
    return true;
  }
  function changeOrder(order){
    if(!orders.includes(order)||mode==='history'||order===state.order)return false;
    open(bank.id,mode==='wrong'?'wrong':order,false,order);
    return true;
  }
  function toggleWrong(){
    open(bank.id,mode==='wrong'?state.order:'wrong');
    return true;
  }
  return {state,open,current,choose,confirm,page,browse,home,changeOrder,toggleWrong,
    get order(){return state.order||'order'},
    get resumed(){return resumed},get bank(){return bank}, get mode(){return mode},get run(){return run},
    get wrong(){return bank.questions.filter(q=>active(state.stats[q.id])).length}
  };
}
module.exports={practice,layouts,modes,orders,keyset,secret};
