'use strict';
const {orders,modes}=require('./session');
const icons=Object.freeze({order:'list-ordered',random:'shuffle',mix:'layers'});

// Anchored to its button in the modal's own document, including detached windows.
// No listeners exist outside the picker while it is closed.
function orderMenu(parent,{el,iconButton,paintIcon,initial,disabled,onOpen,choose}){
  const doc=parent.ownerDocument;
  const box=el(parent,'div','yp-order');
  const trigger=iconButton(box,'yp-order-trigger',icons[initial],modes[initial],toggle);
  trigger.setAttribute('aria-label','答题顺序，'+modes[initial]);
  trigger.setAttribute('data-action','mode');
  trigger.setAttribute('aria-haspopup','menu');
  trigger.setAttribute('aria-expanded','false');
  trigger.disabled=disabled;
  let menu=null,items=[],releaseEscape,observer;
  function outside(event){if(!box.contains(event.target))hide(false)}
  function hide(focus=false){
    if(!menu)return;
    doc.removeEventListener('pointerdown',outside,true);
    doc.removeEventListener('focusin',outside,true);
    doc.defaultView?.removeEventListener('blur',blur);
    observer?.disconnect();observer=undefined;
    releaseEscape?.();releaseEscape=undefined;
    menu.remove();menu=null;items=[];
    trigger.setAttribute('aria-expanded','false');
    if(focus)trigger.focus({preventScroll:true});
  }
  function blur(){hide(false)}
  function show(){
    if(menu||disabled)return;
    releaseEscape=onOpen(()=>hide(true));
    menu=el(box,'div','yp-order-menu');
    menu.setAttribute('role','menu');
    menu.setAttribute('aria-label','答题顺序');
    trigger.setAttribute('aria-expanded','true');
    items=orders.map(key=>{
      const entry=el(menu,'button','yp-order-entry');
      entry.type='button';entry.tabIndex=-1;
      entry.setAttribute('data-value',key);
      entry.setAttribute('role','menuitemradio');
      entry.setAttribute('aria-checked',String(key===initial));
      const icon=el(entry,'span','yp-order-icon');
      icon.setAttribute('aria-hidden','true');paintIcon(icon,icons[key]);
      el(entry,'span','yp-order-label',modes[key]);
      if(initial===key){
        const check=el(entry,'span','yp-order-check');
        check.setAttribute('aria-hidden','true');paintIcon(check,'check');
      }
      entry.onclick=event=>{
        event.stopPropagation();
        hide(key===initial);
        if(key!==initial)choose(key);
      };
      return entry;
    });
    // Clamp to the answer pane when the toolbar wraps in a narrow split.
    const pane=box.closest('.yp');
    const position=()=>{
      if(!menu)return;
      menu.style.transform='';
      const area=pane.getBoundingClientRect(),r=menu.getBoundingClientRect();
      const dx=Math.max(0,area.left+6-r.left)-Math.max(0,r.right-area.right+6);
      if(dx)menu.style.transform='translateX('+dx+'px)';
    };
    position();
    if(doc.defaultView?.ResizeObserver){
      observer=new doc.defaultView.ResizeObserver(position);
      observer.observe(pane);observer.observe(menu);
    }
    doc.addEventListener('pointerdown',outside,true);
    doc.addEventListener('focusin',outside,true);
    doc.defaultView?.addEventListener('blur',blur);
    items[orders.indexOf(initial)].focus({preventScroll:true});
  }
  function toggle(){if(menu)hide(true);else show()}
  box.onkeydown=e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
    if(!menu&&e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
    if(e.key==='Tab'){hide(true);return}
    if(!['ArrowDown','ArrowUp','Home','End','Escape'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    if(!menu){show();return}
    if(e.key==='Escape'){hide(true);return}
    const at=items.indexOf(e.target),n=items.length;
    const index=e.key==='Home'?0:e.key==='End'?n-1:(at+(e.key==='ArrowUp'?-1:1)+n)%n;
    items[index].focus({preventScroll:true});
  };
  return ()=>hide(false);
}
module.exports={orderMenu,orderIcons:icons};
