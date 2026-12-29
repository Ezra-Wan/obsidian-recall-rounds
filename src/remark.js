'use strict';
// Markdown boundaries shared by reading, import checks and edits.

const remarkHeading=/^ {0,3}>[ \t]?\[!note\][-+]?[ \t]+(?:背诵备注|Recall notes?)[ \t]*$/i
const quoteLine=/^ {0,3}>[ \t]?/
const quizBoundary=/^<!--\s*(\/?)\s*quiz\s*-->$/i
const quoteRemark=(text)=>text.split("\n").map(line=>line?"> "+line:">")
function quotedRegion(lines,header){
 let end=header+1
 while(end<lines.length&&quoteLine.test(lines[end]))end++
 return {start:header,end,value:lines.slice(header+1,end).map(s=>s.replace(quoteLine,"")).join("\n")}
}
function findRemark(lines,line){
 let first=line+1
 while(first<lines.length&&!lines[first].trim())first++
 if(remarkHeading.test(lines[first]||""))return quotedRegion(lines,first)
 return null
}
// A side edit is limited to the question the reader clicked. Stop before
// the next question, a sibling heading, a quiz region or a Markdown divider.
function writingParts(note,q,lines=note.rev.split("\n"),from=0){
 const remark=findRemark(lines,q.line)
 let start=remark?.end??q.line+1
 let end=lines.length
 for(let i=from;i<note.entries.length;i++){
  const row=note.entries[i]
  if(row.line>q.line&&(row.base||row.level&&row.level<=(q.level||3))){end=row.line;break}
 }
 while(start<end&&!lines[start].trim())start++
 const answerTitle=lines[start]||""
 if(/^ {0,3}>[ \t]?\[!tip\][-+]?[ \t]+(?:展开答案|Show answer)\s*$/i.test(answerTitle)){
  const part=quotedRegion(lines,start)
  return {lines,remark,answer:{...part,quoted:true}}
 }
 let fence=""
 for(let i=start;i<end;i++){
  const raw=lines[i].trim()
  if(fence){
   if(raw.length>=fence.length&&raw.split("").every(ch=>ch===fence[0]))fence=""
   continue
  }
  // Older notes may end with a guide fence. Never replace it as part of an answer.
  if(quizBoundary.test(raw)||/^(?:-{3,}|\*{3,}|_{3,}|\x60{3,}(?:question-review-guide|recall-rounds-guide))$/.test(raw)||remarkHeading.test(raw)){
   end=i;break
  }
  const code=/^(\x60{3,}|~{3,})/.exec(raw)
  if(code)fence=code[1]
 }
 while(end>start&&!lines[end-1].trim())end--
 return {lines,remark,answer:{start,end,value:lines.slice(start,end).join("\n")}}
}

module.exports={findRemark,quizBoundary,quoteLine,quoteRemark,remarkHeading,writingParts};
