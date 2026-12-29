// node --test tests/tablet.test.cjs
const {test}=require("node:test")
const assert=require("node:assert/strict")
const load=new Function("module","require",
 require("node:fs").readFileSync(require.resolve("../main.js"),"utf8")+
 "\nreturn {bindTouchActions:load('./elements').bindTouchActions, checkmarkLook:load('./marks').checkmarkLook}")
const api=mobile=>load({},()=>({Plugin:class{},Platform:{isMobile:mobile}}))

test("touch defaults enlarge the visible mark without overriding a user's custom size",()=>{
 const desktop=api(false),tablet=api(true)
 assert.equal(desktop.checkmarkLook().size,8.5)
 assert.equal(tablet.checkmarkLook().size,20)
 assert.equal(tablet.checkmarkLook({size:11.5}).size,11.5)
 assert.equal(tablet.checkmarkLook({size:-1}).size,20)
})

function touchRow(){
 const handlers={},hits=[]
 const buttons=[0,1,2].map(i=>({click(){hits.push(i)},closest(){return this}}))
 const row={isConnected:true,contains:b=>buttons.includes(b),
  ownerDocument:{elementFromPoint:x=>buttons[Math.floor(x/44)]},
  addEventListener:(name,fn)=>{handlers[name]=fn}}
 api(true).bindTouchActions(row)
 function send(type,x,props={}){
  handlers[type]({pointerId:1,pointerType:"touch",button:0,isPrimary:true,clientX:x,clientY:22,...props})
 }
 function click(i,detail=1){
  let stopped=false
  handlers.click({target:buttons[i],detail,preventDefault(){},stopImmediatePropagation(){stopped=true}})
  if(!stopped)buttons[i].click()
 }
 return {send,click,hits,row}
}
test("a touch or stylus tap inside one box cannot mark an adjacent box selected by the browser",()=>{
 const {send,click,hits}=touchRow()
 for(const pointerType of ["touch","pen"]){
  send("pointerdown",41,{pointerType})
  send("pointerup",42,{pointerType})
  click(1)
  send("pointerdown",47,{pointerType})
  send("pointerup",48,{pointerType})
  click(1)
 }
 assert.deepEqual(hits,[0,1,0,1])
})
test("dragging, releasing off the button or replacing a stale row cannot mark a different question",()=>{
 const {send,click,hits,row}=touchRow()
 send("pointerdown",38);send("pointerup",47);click(1)
 send("pointerdown",16);send("pointermove",16,{clientY:50});send("pointerup",16);click(0)
 send("pointerdown",120);send("pointerup",135);click(2)
 send("pointerdown",42);send("pointerup",42);row.isConnected=false;click(1)
 assert.deepEqual(hits,[])
})
test("keyboard and mouse activation are independent of previous touch coordinates",()=>{
 const {send,click,hits}=touchRow()
 send("pointerdown",42);send("pointerup",42);click(2,0)
 send("pointerdown",42);send("pointercancel",42)
 send("pointerdown",42,{pointerType:"mouse"});send("pointerup",42,{pointerType:"mouse"});click(1)
 assert.deepEqual(hits,[2,1])
})
