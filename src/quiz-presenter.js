'use strict';
const {optionLabel}=require('./question-text');
const {modes,orders,layouts}=require('./session');

// Keep question ids, answer keys, storage and source paths inside the host.
// Future pages are also ungraded. A reviewed page uses its saved result.
function quizSnapshot(app){
  const v=app.page(),item=v.q,live=v.kind==='live',past=v.kind==='past',browsing=past||v.kind==='future';
  const r=app.run,graded=!!v.result;
  const total=r.round.total,done=Math.min(total,r.round.done+Number(!!r.result&&!r.round.extra));
  const value={
    title:app.bank.name,mode:app.order,modeName:modes[app.order],wrongOnly:app.mode==='wrong',layout:app.state.layout,
    wrong:app.wrong,done,total,progress:total?done/total:0,
    seen:r.seen,correctCount:r.correct,canPrev:v.canPrev,canNext:v.canNext,
    browsing,past,graded,empty:!item,extra:v.extra,live,
    status:v.kind,primary:graded?(done===total?'完成':'下一题'):'确认答案',
    canConfirm:live&&(graded||!!v.selected.length||v.unknown),
    kind:'',count:'',stem:'',choices:[],unknown:!!v.unknown,
    result:v.result,verdict:'',solution:'',picked:'',expected:'',summary:'',home:!!app.current()
  };
  if(!item){
    value.stem=total?'这一轮练完了':app.mode==='history'?'还没有历史错题':'错题本是空的';
    value.summary=total?'共作答 '+r.seen+' 次，答对 '+r.correct+' 次。':'';
    return value;
  }
  value.kind=item.multiple?'多选题':item.options.length===2&&item.options.includes('对')?'判断题':'单选题';
  value.count=(v.extra?'穿插复习 · ':'')+String(v.index).padStart(2,'0')+' / '+String(total).padStart(2,'0');
  value.stem=item.stem;
  value.choices=item.options.map((text,i)=>{
    const selected=v.selected.includes(i),ok=graded&&item.correct.includes(i);
    const state=graded?(ok?(selected?'right':'missed'):selected?'wrong':'idle'):selected?'picked':'idle';
    const mark=state==='wrong'?'×':state==='missed'?(item.multiple&&v.result==='wrong'?'漏选':'正确'):selected?'✓':'';
    return {letter:optionLabel(item,i),text,selected,state,mark,index:i};
  });
  if(graded){
    const partial=v.result==='wrong'&&item.multiple&&v.selected.every(i=>item.correct.includes(i));
    const labels=ids=>ids.map(i=>optionLabel(item,i)).join('、');
    value.verdict=v.result==='correct'?'答对了':v.unknown?'记一下':partial?'漏选了':'答错了';
    value.picked=(past||v.result==='wrong')?(v.unknown?'当时选了「不知道」':'你选了 '+labels(v.selected)):'';
    value.expected=v.result!=='correct'?'正确选项 '+labels(item.correct):'';
    value.summary=[value.verdict,value.picked,value.expected].filter(Boolean).join(' · ');
    value.solution=item.explanation||'';
  }
  return value;
}

// A view requests an operation, never an update to a score or an arbitrary save.
function quizDispatch(app,actions){
  return (name,arg,node)=>{
    const page=app.page();
    switch(name){
      case 'choice':
        if(page.kind!=='live'||page.result||!Number.isInteger(arg)||arg<0||arg>=page.q.options.length)return false;
        actions.choose(arg);break;
      case 'unknown':
        if(page.kind!=='live'||page.result)return false;
        actions.choose(-1);break;
      case 'confirm':
        if(page.kind!=='live'||!page.result&&!page.unknown&&!page.selected.length)return false;
        actions.submit();break;
      case 'prev':case 'next':
        if(name==='prev'?!page.canPrev:!page.canNext)return false;
        actions.flip(name==='prev'?-1:1);break;
      case 'home':return actions.home();
      case 'mode':
        if(!arg)return actions.menu(node,orders.map(key=>[key,modes[key]]),app.order,actions.order);
        if(!orders.includes(arg))return false;
        actions.order(arg);break;
      case 'order':case 'random':case 'mix':actions.order(name);break;
      case 'wrong':actions.wrong();break;
      case 'keys':
        if(!arg)return actions.menu(node,Object.keys(layouts).map(k=>[k,k]),app.state.layout,actions.layout);
        if(!Object.hasOwn(layouts,arg))return false;
        actions.layout(arg);break;
      case 'close':actions.close();break;
      case 'restart':
        if(page.kind!=='summary'||!app.run.round.total)return false;
        actions.restart();break;
      default:return false;
    }
    return true;
  };
}
module.exports={quizSnapshot,quizDispatch};
