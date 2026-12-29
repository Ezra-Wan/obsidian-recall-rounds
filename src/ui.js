'use strict';
const {practice,layouts}=require('./session');
const {orderMenu}=require('./order-menu');
const {bindHistoryLoop}=require('./history-loop');
const {bindPracticeKeys}=require('./shortcuts');
const {quizSnapshot,quizDispatch}=require('./quiz-presenter');

const {createTimer}=require('./latency');
function mount(root,banks,data,save,skipped=0,renderExplanation,renderMedia,hints,host={}){
  let clearExplanation,clearOrder,clearKeys;
  const doc=root.ownerDocument;
  const app=practice(banks,data);
  const {state}=app;
  const timer=createTimer();
  let media=new Map(),epoch=0;
  const inactive=()=>{epoch++;timer.invalidate()};
  const startTimer=()=>{
    inactive();
    const token=epoch;
    function start(){
      if(token===epoch&&!disposed&&app.current()&&!app.run.result&&!app.resumed&&
          !doc.hidden&&doc.hasFocus?.()!==false)timer.start();
    }
    // Slow or missing assets must not teach the scheduler a slow response.
    if(media.size)Promise.all([...media.values()].map(item=>item.ready))
      .then(done=>{if(done.every(Boolean))start()});
    else start();
  };
  let panel=false, disposed=false, revision=0, warning='';
  root.classList.add('yp');
  root.tabIndex=-1;
  function el(parent,tag,cls,text){
    const node=doc.createElement(tag);
    node.className=cls;
    const role=cls.split(' ')[0].slice(3);
    const action=({wrong:'wrong',keys:'keys',close:'close',forget:'unknown',choice:'choice',
      home:'home',turn:cls.includes('yp-prev')?'prev':'next'})[role];
    if(action)node.setAttribute('data-action',action);
    if(text!=null)node.textContent=text;
    parent.appendChild(node);
    return node;
  }
  function button(parent,cls,text,fn) {
    const b=el(parent,'button',cls,text);
    b.type='button'; b.onclick=fn;
    return b;
  }
  function hint(parent,id,message){
    if(hints&&!hints.visible(id))return;
    const row=el(parent,'div','yp-caption yp-hint');
    el(row,'span','',message);
    if(!hints)return;
    const close=button(row,'yp-away','×',()=>{hints.dismiss(id);row.remove();root.focus({preventScroll:true})});
    close.title='关闭提示';close.setAttribute('aria-label','关闭提示');
  }
  function select(parent,label,values,initial,fn){
    const s=el(parent,'select','yp-select');
    s.setAttribute('aria-label',label);
    for (const [id,name] of values){
      const o=el(s,'option','',name); o.value=id;
    }
    s.value=initial; s.onchange=()=>fn(s.value);
    return s;
  }
  function changed(next=false,graded=false) {
    const n=++revision;
    warning='';
    // A snapshot prevents later keypresses mutating an in-flight save.
    const commit=async()=>save(JSON.parse(JSON.stringify(state)),graded);
    commit().catch(()=>{
      if(!disposed && n===revision){
        warning='进度暂未保存，请检查本地存储。';
        (root.querySelector('.yp-warning')||el(root,'div','yp-warning')).textContent=warning;
      }
    });
    draw(next);
  }
  function open(mode,id=app.bank.id,again=false){
    cancelSpace();
    app.open(id,mode,again); hints?.mode(mode); panel=false; keys.reset(); changed(true); startTimer();
  }
  function choose(index){
    if(app.page().kind!=='live'||app.run.result)return;
    app.choose(index);changed();
  }
  function flip(direction){
    cancelSpace();
    const moving=direction===1 && app.page().kind==='live' && !!app.run.result;
    if(!app.browse(direction))return;
    inactive();
    if(moving){changed(true);startTimer()}
    else draw(true);
  }
  function returnToCurrent(){
    cancelSpace();
    if(!app.home())return false;
    draw(true);
    return true;
  }
  function submit(){
    if(returnToCurrent())return;
    if(!app.current())return;
    const moving=!!app.run.result;
    if(!moving && !app.run.unknown && !app.run.selected.length)return;
    if(doc.hidden||doc.hasFocus?.()===false)inactive();
    if(app.confirm(moving?null:timer.finish())) {
      changed(moving,!moving);
      if(moving)startTimer();
      if(!moving)revealFeedback();
    }
  }
  function revealFeedback(){
    const footer=root.querySelector('.yp-foot');
    if(!footer)return;
    footer.scrollIntoView({block:'nearest'});
    const section=root.querySelector('.yp-explanation');
    if(!section?.getBoundingClientRect)return;
    // Keep the verdict and next button visible even for a very long solution.
    const viewport=root.getBoundingClientRect(),box=section.getBoundingClientRect();
    const available=Math.max(0,footer.getBoundingClientRect().top-viewport.top-12);
    const overflow=Math.max(0,Math.min(box.bottom,box.top+156)+16-viewport.bottom);
    root.scrollTop+=Math.min(available,overflow);
  }
  function showKeys(on){
    cancelSpace();inactive();panel=on;keys.reset();draw();
  }

  function changeOrder(order){
    if(!app.changeOrder(order))return;
    keys.reset();panel=false;hints?.mode(app.order);changed(true);startTimer();
  }
  function showHistory(){
    if(!disposed&&app.mode!=='history')open('history',app.bank.id,true);
  }
  function toggleWrong(){
    if(app.mode==='history')return open(state.mode==='wrong'?'wrong':app.order);
    keys.reset();app.toggleWrong();panel=false;changed(true);startTimer();
  }
  function layout(name){state.layout=name;hints?.layout(name);keys.reset();changed()}
  const dispatch=quizDispatch(app,{choose,submit,flip,home:returnToCurrent,layout,
    order:changeOrder,wrong:toggleWrong,menu:host.menu||(()=>false),close:()=>host.close?.(),
    restart:()=>open(app.mode,app.bank.id,true)});
  function paintIcon(node,id){
    if(host.setIcon)host.setIcon(node,id);
    if(!node.firstChild)node.textContent=({keyboard:'⌨','book-x':'☒',history:'↶',x:'×','list-ordered':'☷',shuffle:'⤨',layers:'▱',check:'✓'})[id]||'';
  }
  function iconButton(parent,cls,glyph,label,run){
    const node=button(parent,cls,null,run);
    node.setAttribute('aria-label',label);node.title=label;
    paintIcon(node,glyph);
    return node;
  }
  function draw(reset=false) {
    historyLoop.cancel();
    const scroll=reset ? 0 : root.scrollTop;
    clearExplanation?.();clearExplanation=undefined;
    clearOrder?.();clearOrder=undefined;
    clearKeys?.();clearKeys=undefined;
    root.replaceChildren();
    const {bank,run,mode,wrong}=app, {round}=run;
    const {q,kind,index,extra,result,unknown,canPrev,canNext}=app.page();
    const past=kind==='past', future=kind==='future', browsing=past||future;
    // A selection redraws the controls. Reuse loaded fields on this page so
    // MathJax and image loads survive keyboard input without flashing.
    const old=media;
    media=new Map();
    function field(parent,tag,cls,text,slot){
      const prev=old.get(slot);
      if(prev&&prev.id===q.id&&prev.source===q.path&&prev.text===text){
        old.delete(slot);
        media.set(slot,prev);
        parent.appendChild(prev.host);
        return prev.host;
      }
      const host=el(parent,tag,cls,text);
      const rendering=renderMedia?.(host,text,q.path||'');
      if(rendering)media.set(slot,{...rendering,host,id:q.id,source:q.path,text});
      return host;
    }
    const publicState=quizSnapshot(app);
    root.setAttribute('data-mode',app.order);
    root.setAttribute('data-wrong-only',String(mode==='wrong'));
    root.setAttribute('data-state',kind);
    root.setAttribute('data-result',result||'');
    const bar=el(root,'header','yp-tools');
    const tools=el(bar,'div','yp-bank');
    if(banks.length>1){
      select(tools,'选择题库',banks.map(b=>[b.id,b.name+' · '+b.questions.length]),bank.id,id=>open(mode==='history'?'order':mode,id));
    }else{
      const title=el(tools,'span','yp-book',bank.name);
      title.title=bank.name;
    }
    if(host.openSkins)iconButton(tools,'yp-skins','palette','切换皮肤',host.openSkins);
    const practice=el(bar,'div','yp-practice');
    practice.setAttribute('role','group');practice.setAttribute('aria-label','练习');
    clearOrder=orderMenu(practice,{el,iconButton,paintIcon,initial:app.order,disabled:mode==='history',
      onOpen:dismiss=>{keys.reset();inactive();return host.onEscape?.(dismiss)},choose:key=>dispatch('mode',key)});
    const wrongLabel=mode==='history'?'返回练习':mode==='wrong'?'返回全部题目':'错题本';
    const wrongKey=iconButton(practice,'yp-wrong',mode==='history'?'history':'book-x',wrongLabel,()=>dispatch('wrong'));
    wrongKey.setAttribute('aria-pressed',String(mode==='wrong'||mode==='history'));
    wrongKey.title=wrongLabel+(mode==='wrong'||mode==='history'?'':' · '+wrong);
    el(bar,'i','yp-divider').setAttribute('aria-hidden','true');
    const shortcut=iconButton(bar,'yp-keys','keyboard','键位设置',()=>showKeys(!panel));
    shortcut.setAttribute('aria-expanded',String(panel));
    if(host.close)iconButton(bar,'yp-close','x','关闭',host.close);
    if(panel){
      clearKeys=host.onEscape?.(()=>showKeys(false));
      const row=el(root,'div','yp-panel');
      const group=el(row,'div','yp-presets');
      for(const name of Object.keys(layouts)){
        const btn=button(group,'yp-preset',name,()=>layout(name));
        btn.setAttribute('aria-pressed',String(state.layout===name));
      }
      button(row,'yp-link','完成',()=>showKeys(false));
    }
    const line=el(root,'div','yp-line');
    el(line,'div','yp-progress').style.width=100*publicState.progress+'%';
    const body=el(root,'section','yp-body');
    if(!q) {
      const end=el(body,'section','yp-end');
      el(end,'h2','yp-stem',publicState.stem);
      if(!round.total){
        el(end,'p','yp-caption',mode==='history'?'答错过的题会留在这里。':'错题多次答对后会自动移出。');
        button(end,'yp-action','返回练习',()=>dispatch('wrong')).setAttribute('data-action','wrong');
      }else{
        el(end,'p','yp-endtext',publicState.summary);
        const btns=el(end,'div','yp-endbuttons');
        if(canPrev)button(btns,'yp-link yp-review','答题记录',()=>dispatch('prev')).setAttribute('data-action','prev');
        if(wrong){
          const action=mode==='wrong'?'restart':'wrong';
          button(btns,'yp-action','练错题 · '+wrong,()=>dispatch(action)).setAttribute('data-action',action);
        }
        if(mode!=='wrong') button(btns,wrong?'yp-link':'yp-action','再来一轮',()=>dispatch('restart')).setAttribute('data-action','restart');
        else button(btns,wrong?'yp-link':'yp-action','返回练习',()=>dispatch('wrong')).setAttribute('data-action','wrong');
      }
    }else{
      const meta=el(body,'div','yp-meta');
      el(meta,'span','yp-kind',publicState.kind);
      const nav=el(meta,'nav','yp-nav');
      nav.setAttribute('aria-label','翻题');
      function turn(delta,label,enabled){
        const b=button(nav,'yp-turn '+(delta<0?'yp-prev':'yp-next'),null,()=>flip(delta));
        b.setAttribute('aria-label',label);
        b.title=label;
        b.setAttribute('aria-keyshortcuts',delta<0?'ArrowLeft':'ArrowRight');
        b.disabled=!enabled;
      }
      if(browsing){
        const home=button(nav,'yp-home',null,returnToCurrent);
        const label=app.current()?'回到当前题':'返回总结';
        home.setAttribute('aria-label',label);
        home.setAttribute('aria-keyshortcuts','Space');
        home.title=label;
      }
      turn(-1,'上一题',canPrev);
      el(nav,'span','yp-count',publicState.count);
      turn(1,past&&!app.current()&&index===round.total?'返回总结':
        !browsing&&result&&!extra&&index===round.total?'完成本轮':'下一题',canNext);
      const heading=field(body,'h2','yp-stem',q.stem,'stem');
      heading.setAttribute('aria-live','polite');
      const list=el(body,'div','yp-choices'+(browsing?' is-browsing':''));
      for(const opt of publicState.choices){
        const mark=({picked:'picked',right:'right',missed:'right',wrong:'miss'})[opt.state];
        const b=button(list,'yp-choice '+(mark?'is-'+mark:''),null,()=>dispatch('choice',opt.index));
        b.setAttribute('aria-pressed',String(opt.selected));
        b.setAttribute('data-state',opt.state);
        b.disabled=browsing||!!result;
        el(b,'span','yp-letter',opt.letter);
        field(b,'span','yp-option',opt.text,opt.index);
        if(opt.mark)el(b,'span','yp-mark',opt.mark);
      }
      const foot=el(body,'div','yp-foot');
      if(!result){
        const forget=button(foot,'yp-forget',null,()=>dispatch('unknown'));
        forget.disabled=browsing;
        forget.setAttribute('aria-pressed',String(unknown));
        el(forget,'span','','不知道');
      }else{
        const msg=el(foot,'div','yp-result '+(result==='correct'?'is-good':result==='wrong'?'is-wrong':''));
        msg.setAttribute('role','status');
        el(msg,'strong','',publicState.verdict);
        if(publicState.picked)el(msg,'span','yp-yours',publicState.picked);
        if(publicState.expected)el(msg,'span','',publicState.expected);
      }
      if(!past){
        const go=button(foot,'yp-action',null,()=>dispatch('confirm'));
        go.setAttribute('data-action','confirm');
        el(go,'span','',publicState.primary);
        if(!browsing&&!panel){
          go.setAttribute('aria-keyshortcuts','Space');
          if(!result)go.title='松开空格确认';
        }
        go.disabled=!publicState.canConfirm;
      }
      if(result&&q.explanation?.trim()){
        const section=el(body,'details','yp-explanation');
        section.open=true;
        const label=el(section,'summary','yp-explanation-title','答案解析');
        // Clicking the disclosure should leave Space available for the quiz.
        label.onmousedown=e=>{if(e.button===0)e.preventDefault()};
        const note=el(section,'div','yp-note',q.explanation);
        if(renderExplanation)clearExplanation=renderExplanation(note,q);
      }
      if(mode==='wrong'&&!browsing)hint(body,'retire','多次答对后，题目会自动移出错题本。');
    }
    for(const item of old.values())item.dispose();
    if(skipped)hint(body,'skipped','已跳过 '+skipped+' 项无法识别或重复的内容。');
    el(root,'div','yp-warning',warning).setAttribute('role','alert');
    root.focus({preventScroll:true});root.scrollTop=scroll;
  }
  const keys=bindPracticeKeys(root,app,{inactive,submit,choose,flip,showHistory,showKeys,panel:()=>panel,disposed:()=>disposed});
  const {cancelSpace}=keys;
  const historyLoop=bindHistoryLoop(root,showHistory,()=>{keys.reset();inactive()});
  draw(true);startTimer();
  return ()=>{disposed=true;
    clearExplanation?.();
    inactive();
    for(const item of media.values())item.dispose();
    media.clear();
    clearOrder?.();clearKeys?.();historyLoop.dispose();keys.dispose();
    root.replaceChildren()};
}
module.exports={mount};
