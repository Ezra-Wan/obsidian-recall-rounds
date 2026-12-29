'use strict';

function el(parent,cls,text,tag="div"){
 const e=parent.ownerDocument.createElement(tag);e.className=cls
 if(text!=null)e.textContent=text
 parent.appendChild(e);return e
}

// Android may snap the event target to the next button even though the down
// coordinate is still inside this one. Only correct a completed tap in this row.
function bindTouchActions(row){
 let tap
 function at(e){
  const button=row.ownerDocument.elementFromPoint(e.clientX,e.clientY)?.closest("button")
  return button&&row.contains(button)?button:null
 }
 row.addEventListener("pointerdown",e=>{
  tap=null
  if((e.pointerType!=="touch"&&e.pointerType!=="pen")||!e.isPrimary||e.button!==0)return
  tap={id:e.pointerId,button:at(e),x:e.clientX,y:e.clientY}
 })
 row.addEventListener("pointermove",e=>{
  if(tap&&tap.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>10)tap.moved=true
 })
 row.addEventListener("pointercancel",()=>{tap=null})
 row.addEventListener("pointerup",e=>{
  if(!tap||tap.id!==e.pointerId)return
  if(tap.moved||at(e)!==tap.button)tap.button=null
  tap.time=Date.now()
 })
 row.addEventListener("click",e=>{
  const pressed=tap
  tap=null
  if(!e.detail||!pressed?.time||Date.now()-pressed.time>600)return
  const actual=e.target.closest("button")
  if(actual===pressed.button)return
  e.preventDefault();e.stopImmediatePropagation()
  if(pressed.button&&row.isConnected&&row.contains(pressed.button))pressed.button.click()
 },true)
 // Two quick marks must not trigger the reader's double-tap-to-edit gesture.
 for(const event of ["touchstart","touchend","dblclick"]){
  row.addEventListener(event,e=>e.stopPropagation(),{passive:true})
 }
}
function btn(p,t,title,fn){
 const b=el(p,"xr-btn",t,"button");b.title=title;b.setAttribute("aria-label",title)
 b.onmousedown=e=>{e.stopPropagation();e.preventDefault()}
 b.onclick=e=>{e.stopPropagation();e.preventDefault();fn()};return b
}
// A note can be in more than one group. The previous single numeric assignment
// still works. Membership does not affect the identity or progress of a card.
function keyboardButton(p,css,title,click){
 const b=el(p,css,title,"button");b.type="button"
 b.onclick=e=>{e.preventDefault();e.stopPropagation();click(e)}
 return b
}
function getField(p,title,placeholder){
 const field=el(p,"xr-field",null,"input")
 field.type="text";field.placeholder=placeholder;field.autocomplete="off";field.setAttribute("aria-label",title)
 return field
}
function preferenceRow(root,title){
 const row=el(root,"xr-pref-row sv-pref-line")
 el(row,"xr-pref-label sv-pref-name",title,"span")
 return el(row,"xr-pref-control sv-pref-control")
}

module.exports={bindTouchActions,btn,el,getField,keyboardButton,preferenceRow};
