'use strict';
const {active,createRound,advance,record}=require('./src/engine');
const assert=require('node:assert/strict');
function random(seed){
  let x=seed;
  return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296};
}
const trials=200;
const table=[];
for(const size of [1,2,4,10,40,360]){
  const ids=Array.from({length:size},(_,i)=>'i'+i);
  for(const mode of ['order','random','mix']){
    for(const profile of ['all-correct','first-wrong','every-fifth-wrong']){
      let extras=0,w=0;
      for(let seed=1;seed<=trials;seed++){
        const rng=random(seed),stats={},round=createRound(ids,mode,stats,rng);
        const last=new Map(),counts=new Map(),main=[];
        let j=0,prevExtra=-1e4;
        while(round.current!=null){
          const id=round.current;
          if(round.extra){
            extras++;w+=Number(active(stats[id]));
            assert.ok(j-last.get(id)-1>=Math.min(16,Math.max(1,Math.floor(size/2))));
            assert.ok(round.done-prevExtra>=Math.min(6,Math.max(2,Math.floor(size/2))));
            prevExtra=round.done;
            counts.set(id,(counts.get(id)||0)+1);assert.ok(counts.get(id)<=2);
          }else main.push(id);
          last.set(id,j);
          const bad=!round.extra&&((profile==='every-fifth-wrong' && round.done%5===0)||(profile==='first-wrong'&&round.done===0));
          record(stats,id,bad?'wrong':'correct',{nowMs:j*4000});
          advance(round,stats,rng,j*4000);j++;assert.ok(j<=size*2);
        }
        assert.deepEqual(main,round.queue);assert.equal(round.done,size);
      }
      table.push({size,mode,profile,wrong:w/trials,correct:(extras-w)/trials,all:extras/trials});
    }
  }
}
console.log('size,mode,profile,wrong,correct,all');
for(const row of table) console.log(Object.values(row).join(','));