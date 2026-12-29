'use strict';

// The parser records a closed literal with matching, unlabelled fences.
const literalFence=/^(\x60{3,}|~{3,})\n([\s\S]*?)^\1$/gm;
// Keep whitespace and punctuation inside programs significant for IDs,
// duplicate detection and matching a shuffled answer to its source.
function normalizeOutsideCode(format){
  return text=>{
    if(!text.includes('\n'))return format(text);
    let from=0;
    const parts=[];
    for(const m of text.matchAll(literalFence)){
      parts.push(format(text.slice(from,m.index)),m[2]);
      from=m.index+m[0].length;
    }
    if(!from)return format(text);
    parts.push(format(text.slice(from)));
    return '\0'+JSON.stringify(parts);
  };
}

const normalize=normalizeOutsideCode(s=>s.normalize('NFC').trim().replace(/[ \t]+/g,' '));
const answerKey=q=>JSON.stringify(q.correct.map(i=>normalize(q.options[i])).sort());

// Rank answers by option content. A permutation changes the letter displayed
// on screen, not this value. No new copy of source text is needed in stats.
function answerOrder(q){
  const labels=q.options.map(normalize),sorted=[...labels].sort();
  return q.correct.map(i=>sorted.indexOf(labels[i])).sort((a,b)=>a-b).join(',');
}

// Labels follow the source or the option's position, never the keyboard layout.
function optionLabel(q,index){
  if(q.optionLabels?.[index])return q.optionLabels[index];
  // Legacy JSON banks have no A–Z limit.
  let label='';
  for(let i=index;i>=0;i=Math.floor(i/26)-1)label=String.fromCharCode(65+i%26)+label;
  return label;
}

module.exports={literalFence,normalizeOutsideCode,normalize,answerKey,answerOrder,optionLabel};
