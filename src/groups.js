'use strict';

const colors=["var(--xr-first)","var(--xr-second)","var(--xr-third)"]
const defaults={autoGroup:0,syncByTitle:false,omitSections:"",omitFiles:"",first:"主组",second:"第二组"}
const groupIds=v=>Array.isArray(v)?[...new Set(v.filter(id=>Number.isInteger(id)&&id>0))]:Number.isInteger(v)&&v>0?[v]:[]
const compact=ids=>ids.length>1?ids:ids[0]||0
function setupGroups(state){
 if(!Array.isArray(state.decks)){
  const assigned=new Set([state.options.autoGroup,...Object.values(state.groups),...Object.values(state.folders)].flatMap(groupIds))
  state.decks=[{id:1,name:state.options.first||"主组"}]
  if(assigned.has(2)||state.options.second!=="第二组")state.decks.push({id:2,name:state.options.second||"第二组"})
 }
 state.nextDeck=Math.max(state.nextDeck||1,1,...state.decks.map(d=>d.id+1))
}
function labelOf(path){return path.split("/").pop().replace(/\.md$/i,"")}

module.exports={colors,compact,defaults,groupIds,labelOf,setupGroups};
