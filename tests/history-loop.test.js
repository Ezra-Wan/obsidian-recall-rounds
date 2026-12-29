'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {isLoop}=require('../src/history-loop');

const path=(line,n=72)=>Array.from({length:n+1},(_,i)=>line(i/n));
function circle({x=50,y=46,start=0,arc=2*Math.PI,n=52}={}) {
  return path(i=>{
    const t=start+i*arc;
    return {x:334+x*Math.cos(t),y:177+y*Math.sin(t)};
  },n);
}

test('手指和触控笔的正反方向、不同起点、稍扁和不完全闭合的圈',()=>{
  for(const n of [10,16,40,120,250]){
    for(const start of [0,.8,1.56,3.14]){
      for(const arc of [5.87,2*Math.PI,6.67,-5.87,-2*Math.PI,-6.67]){
        assert.ok(isLoop(circle({x:68,y:48,start,arc,n})),[n,start,arc].join(','));
      }
    }
  }
  const wobbly=circle().map(({x,y},i)=>({x:x+2*Math.sin(i*.37),y:y+3*Math.sin(i*.63)}));
  assert.ok(isLoop(wobbly));
});
test('点击、划过、返回划、半圆、涂抹、交叉、绕多圈和极窄椭圆不触发',()=>{
  const examples=[
    [],[{x:1,y:1}],circle({x:7,y:10}),circle({n:4}),circle({x:21,y:128}),
    circle({arc:Math.PI}),circle({arc:Math.PI*1.5}),circle({arc:4*Math.PI}),
    path(i=>({x:100*i,y:100*i})),
    path(i=>({x:100*Math.sin(i*2*Math.PI),y:100*Math.sin(i*4*Math.PI)})),
    path(i=>({x:i*80,y:80*Math.sin(i*50)})),
    path(i=>({x:50*Math.cos(i*Math.PI*2),y:50*Math.abs(Math.sin(i*Math.PI*2))})),
    [...circle(),{x:NaN,y:38}],circle({n:900}),
    [...circle({arc:4}),...circle({arc:4}).reverse()]
  ];
  for(const [i,p] of examples.entries())assert.equal(isLoop(p),false,'case '+i);
});
