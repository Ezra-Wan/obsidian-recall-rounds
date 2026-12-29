'use strict';
const {nextRound}=require('./review');

// A button belongs to the exact question that was painted. Do not act on
// its replacement if the note, membership or marks changed in the meantime.
function recallControls(study,q,onNote){
  const level=study.mark(q),skipped=study.skipped(q),star=study.isFavorite(q);
  const canSkip=study.overall(q)==null;
  const state={title:q.title,level,skipped,star,hasNote:!!q.hasRemark,canSkip,
    skipName:study.guideLang==='en'?(skipped?'Restore':'Skip'):(skipped?'恢复':'免背')};
  function dispatch(action){
    if(q.conflict||!study.valid(q)||skipped!==study.skipped(q))return false;
    if(action==='skip'){
      if(!canSkip||study.overall(q)!=null)return false;
      study.setQuestion(q,!skipped);
      return true;
    }
    if(skipped)return false;
    if(action==='note'){onNote();return true}
    if(action==='star'){
      if(study.isFavorite(q)!==star)return false;
      study.setFavorite(q,!star);
      return true;
    }
    if(typeof action!=='string'||!/^mark[123]$/.test(action)||study.mark(q)!==level)return false;
    study.setMark(q,nextRound(level,Number(action.at(-1))));
    return true;
  }
  return {state,dispatch};
}
module.exports={recallControls};
