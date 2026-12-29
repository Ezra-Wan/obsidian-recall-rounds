'use strict';
const {keyset,secret}=require('./session');

// Event ownership is per modal, including a modal attached to another document.
function bindPracticeKeys(root,app,{inactive,submit,choose,flip,showHistory,showKeys,panel,disposed}){
  const doc=root.ownerDocument,state=app.state;
  let seq=[];
  // One Space press belongs to one view. Read the selection on release,
  // never on a timer. Option changes redraw the view but keep the press.
  let spaceHeld=false;
  const heldOptions=new Set();
  const isSpace=e=>e.key===' '||e.code==='Space';
  const keyId=e=>e.code||e.key.toUpperCase();
  function cancelSpace(){
    if(!spaceHeld)return;
    spaceHeld=false;
    root.classList.remove('yp-space-held');
  }
  function loseFocus(){
    cancelSpace();
    heldOptions.clear();
    inactive();
  }
  function focusOut(e){
    if(e.relatedTarget&&!root.contains(e.relatedTarget))loseFocus();
  }
  function passThrough(e){
    return e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.isComposing||e.keyCode===229||
      (e.composedPath?.()[0]||e.target).closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"]),.yp-order-menu,.yp-explanation summary,.yp-note a,.yp-note button');
  }
  function keyup(e){
    heldOptions.delete(keyId(e));
    if(!spaceHeld||!isSpace(e))return;
    cancelSpace();
    if(disposed()||panel()||passThrough(e)||doc.hidden||doc.hasFocus?.()===false)return;
    e.preventDefault();e.stopPropagation();
    submit();
  }
  function keydown(e) {
    if(passThrough(e)||e.key==='Tab'||e.key==='Escape'&&!panel()){
      cancelSpace();return;
    }
    const k=e.key.length===1?e.key.toUpperCase():e.key;
    const take=()=>{e.preventDefault();e.stopPropagation()};
    if(panel()) {
      if(k==='Escape'){take(); showKeys(false);return}
      if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','B','A'].includes(k)){
        if(k!=='Shift')seq=[];
        return;
      }
      take();if(e.repeat)return;
      const part=secret(seq,k);seq=part.seq;
      if(part.match)showHistory();
      return;
    }
    if(['ArrowLeft','ArrowRight','PageUp','PageDown'].includes(k)){
      take();if(!e.repeat)flip(k==='ArrowLeft'||k==='PageUp'?-1:1);
      return;
    }
    const {q,kind}=app.page();
    if(!q)return;
    if(isSpace(e)){
      const target=e.composedPath?.()[0]||e.target;
      if(target.closest?.('.yp-tools button,.yp-nav button,.yp-away'))return;
      if(target.getRootNode?.().host&&target.closest?.('button,[role=button]')&&
        !['confirm','choice'].includes(target.closest('[data-action]')?.dataset.action))return;
      take();
      if(!e.repeat&&!spaceHeld&&!doc.hidden&&doc.hasFocus?.()!==false){
        spaceHeld=true;
        root.classList.add('yp-space-held');
      }
      return;
    }
    if(kind!=='live'||k.length!==1)return;
    const {keys,unknown}=keyset(state.layout,q.options.length);
    const i=keys.indexOf(k);
    if(i<0 && k!==unknown)return;
    take();
    const id=keyId(e);
    if(e.repeat||heldOptions.has(id))return;
    heldOptions.add(id);
    if(!app.run.result)choose(i);
  }
  root.addEventListener('keydown',keydown,true);
  root.addEventListener('keyup',keyup,true);
  root.addEventListener('focusout',focusOut);
  root.addEventListener('compositionstart',cancelSpace,true);
  doc.defaultView?.addEventListener('blur',loseFocus);
  doc.addEventListener?.('visibilitychange',loseFocus);
  return {cancelSpace,reset(){cancelSpace();seq=[]},dispose(){
    cancelSpace();heldOptions.clear();
    doc.defaultView?.removeEventListener('blur',loseFocus);
    doc.removeEventListener?.('visibilitychange',loseFocus);
    root.removeEventListener('keyup',keyup,true);
    root.removeEventListener('focusout',focusOut);
    root.removeEventListener('compositionstart',cancelSpace,true);
    root.removeEventListener('keydown',keydown,true);
  }};
}
module.exports={bindPracticeKeys};
