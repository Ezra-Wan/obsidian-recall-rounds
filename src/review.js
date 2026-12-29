'use strict';
// Selection without any browser or Obsidian dependencies.

// Each indexed note contributes once, even when it belongs to several groups.
// Finish the first pass before mixing later rounds. A one-check question has
// two chances for each chance of a two-check question. No schedule is stored.
function pickReview(plugin,groupId=null,random=Math.random,favoritesOnly=false){
 const groups=new Set(plugin.s.decks.map(g=>g.id))
 const buckets=[[],[],[]]
 let conflicts=0,completed=0,pending=false
 for(const note of plugin.items){
  if(!note.def||note.blocked||!note.members.some(id=>groups.has(id)&&(groupId==null||groupId===id)))continue
  if(plugin.raw.get(note.path)?.list.pending){pending=true;continue}
  for(const q of note.qs){
   if(plugin.skipped(q)||favoritesOnly&&!plugin.isFavorite(q))continue
   if(q.conflict){conflicts++;continue}
   const round=plugin.mark(q)
   if(round>=3&&!favoritesOnly){completed++;continue}
   buckets[favoritesOnly?0:round]?.push(q)
  }
 }
 const [fresh,once,twice]=buckets
 // Choose a round before avoiding a repeat. Otherwise a deck with one
 // question in each round would always alternate, losing the preference.
 if(!fresh.length&&pending)return {pending}
 if(!fresh.length&&!once.length&&!twice.length)return {conflicts,completed}
 const round=fresh.length?fresh:random()*(2*once.length+twice.length)<2*once.length?once:twice
 if(round.length>1&&plugin.lastReviewKey){
  const previous=round.findIndex(q=>q.key===plugin.lastReviewKey)
  if(previous>=0)round.splice(previous,1)
 }
 return {question:round[Math.floor(random()*round.length)]}
}
const nextRound=(current,goal)=>current===goal?goal-1:goal

module.exports={nextRound,pickReview};
