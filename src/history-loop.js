'use strict';

// A loose single loop in either direction. Use CSS pixels, irrespective of DPI.
// Check the turn around the centre as well as closure: a return swipe also ends
// where it started, while a figure eight and scribbles reverse direction.
function isLoop(points) {
  if(points.length<9||points.length>512)return false;
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const {x,y} of points){
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    x0=Math.min(x0,x); y0=Math.min(y0,y);
    x1=Math.max(x1,x); y1=Math.max(y1,y);
  }
  const w=x1-x0,h=y1-y0,small=Math.min(w,h),large=Math.max(w,h);
  if(small<36||small/large<.54)return false;
  const a=points[0],b=points.at(-1);
  if(Math.hypot(a.x-b.x,a.y-b.y)>.38*small)return false;
  let px,py,turn=0,motion=0,area=0;
  for(let i=0;i<=points.length;i++){
    const p=points[i%points.length];
    const x=2*(p.x-x0)/w-1,y=2*(p.y-y0)/h-1;
    if(Math.hypot(x,y)<.48)return false;
    if(i){
      const cross=px*y-py*x;
      const angle=Math.atan2(cross,px*x+py*y);
      if(Math.abs(angle)>1.12)return false;
      if(i<points.length){turn+=angle;motion+=Math.abs(angle)}
      area+=cross;
    }
    px=x;py=y;
  }
  const coverage=Math.abs(area)/8;
  return coverage>=.55&&coverage<=.94&&Math.abs(turn)>=5.35&&
    Math.abs(turn)<=7.22&&Math.abs(turn)>=.78*motion;
}

// A tap is still handled by the original button. A dragging finger or pen owns
// exactly one stroke. Do not install document-level move handlers while idle.
function bindHistoryLoop(root,open,onStart){
  const doc=root.ownerDocument,win=doc.defaultView;
  let stroke,ink,clearBlock;
  function clear(){
    if(!stroke)return;
    const {target,id}=stroke;
    stroke=null;
    doc.removeEventListener('pointerdown',second,true);
    doc.removeEventListener('pointermove',move,true);
    doc.removeEventListener('pointerup',end,true);
    doc.removeEventListener('pointercancel',cancel,true);
    doc.removeEventListener('visibilitychange',cancel);
    target.removeEventListener('lostpointercapture',cancel);
    win?.removeEventListener('blur',cancel);
    if(target.hasPointerCapture?.(id))target.releasePointerCapture(id);
    ink?.remove();ink=null;
  }
  function cancel(){clear()}
  function second(e){if(stroke&&stroke.id!==e.pointerId)clear()}
  function point(e){
    const s=stroke;
    if(!s||s.points.length>512)return;
    const last=s.points.at(-1),x=e.clientX,y=e.clientY;
    if(last&&Math.hypot(last.x-x,last.y-y)<2)return;
    s.points.push({x,y});
    if(!s.drag&&Math.hypot(s.points[0].x-x,s.points[0].y-y)>11)s.drag=true;
    if(!s.drag)return;
    if(!ink){
      const ns='http://www.w3.org/2000/svg';
      ink=doc.createElementNS(ns,'svg');
      ink.setAttribute('class','yp-history-ink');
      ink.setAttribute('aria-hidden','true');
      const path=doc.createElementNS(ns,'polyline');
      path.setAttribute('points',s.points[0].x+','+s.points[0].y);
      ink.appendChild(path);
      doc.body.appendChild(ink);
    }
    // Append points without redrawing the entire path for each pen sample.
    const line=ink.firstChild;
    const dot=ink.createSVGPoint();
    dot.x=x;dot.y=y;
    line.points.appendItem(dot);
  }
  function move(e){
    if(stroke?.id!==e.pointerId)return;
    const batch=e.getCoalescedEvents?.();
    if(batch?.length)for(const p of batch)point(p);
    point(e);
  }
  // Safari can synthesize a click on the original control after touch release.
  // Never consume a new pointer press or a keyboard-generated click.
  function blockClick(){
    clearBlock?.();
    const done=()=>{
      doc.removeEventListener('click',ignore,true);
      doc.removeEventListener('pointerdown',done,true);
      win.clearTimeout(timer);
      clearBlock=null;
    };
    const ignore=e=>{
      if(e.detail!==0&&e.composedPath().includes(root)){e.preventDefault();e.stopImmediatePropagation()}
      done();
    };
    const timer=win.setTimeout(done,550);
    doc.addEventListener('click',ignore,true);
    doc.addEventListener('pointerdown',done,true);
    clearBlock=done;
  }
  function end(e){
    if(stroke?.id!==e.pointerId)return;
    point(e);
    const {points,drag,target}=stroke;
    clear();
    if(!drag||!target.isConnected)return;
    e.preventDefault();
    blockClick();
    if(isLoop(points))open();
  }
  function start(e){
    if(stroke||e.isPrimary===false||e.button!==0||e.defaultPrevented||
      !['touch','pen'].includes(e.pointerType))return;
    const target=e.composedPath().find(n=>n?.dataset?.action==='keys');
    if(!target||target.disabled)return;
    onStart();
    stroke={target,id:e.pointerId,points:[],drag:false};
    point(e);
    try{target.setPointerCapture?.(e.pointerId)}catch{/* Document listeners also cover simulated input. */}
    doc.addEventListener('pointerdown',second,true);
    doc.addEventListener('pointermove',move,true);
    doc.addEventListener('pointerup',end,true);
    doc.addEventListener('pointercancel',cancel,true);
    doc.addEventListener('visibilitychange',cancel);
    target.addEventListener('lostpointercapture',cancel);
    win?.addEventListener('blur',cancel);
  }
  root.addEventListener('pointerdown',start,true);
  return {cancel,dispose(){
    clear();clearBlock?.();
    root.removeEventListener('pointerdown',start,true);
  }};
}
module.exports={isLoop,bindHistoryLoop};
