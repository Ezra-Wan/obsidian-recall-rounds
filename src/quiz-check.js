'use strict';
const {catalog,signature,answerKey}=require('./collections');
const {parseMarkdown}=require('./markdown');
const {mediaParts}=require('./media');

// A note check and the external report use the same question identities, options
// and conflicts. Never add diagnostics or source positions to saved questions.
function inspectQuizNote(text,path){
  const report={issues:[],lines:[],fields:[],inline:[]};
  const {questions,skipped}=parseMarkdown(text,path,report);
  const set=catalog([{id:'current',name:path,path,questions}]).join(['current']);
  const issues=[...report.issues],first=new Map(),copies=new Map();
  for(const [i,q] of questions.entries()){
    const key=signature(q),prior=first.get(key);
    if(!prior)first.set(key,{answer:answerKey(q),line:report.lines[i]});
    else if(answerKey(q)!==prior.answer)issues.push({line:report.lines[i],reason:'与第 '+prior.line+' 行的答案不同'});
    else copies.set(i,prior.line);
  }
  const summary=[];
  if(report.marked&&!set.total&&!issues.length)summary.push('仅识别 quiz 标记内的题目');
  if(set.duplicates)summary.push('合并重复题 '+set.duplicates+' 道');
  const info={count:set.total,summary,issues:issues.sort((a,b)=>a.line-b.line)};
  // Only materialize answers on explicit request. The ordinary preview stays compact.
  const details=()=>quizReport(text,report,questions,skipped,info,copies,set.conflicts.length);
  return {...info,details};
}

function visibleText(value){
  return mediaParts(value).filter(p=>p.type==='text').map(p=>p.raw).join(' ')
    .replace(/\x60[^\x60\n]*\x60/g,' ').normalize('NFKC');
}
function possibleLeak(value,answer){
  const s=visibleText(value);
  if(/(?:参考|正确)?答案\s*[:是为]\s*[A-Za-z]|【(?:参考|正确)?答案】|[✔✓☑✅]|[（(【\[]\s*(?:正确(?:答案)?|对|√)\s*[）)】\]]/u.test(s))return true;
  // A letter inside math/code, or a different letter in ordinary prose, is not a key.
  const key=answer.slice().sort().join('');
  return [...s.matchAll(/[(【\[]\s*([a-zA-Z](?:[\s,、;\/]*[a-zA-Z])*)\s*[)】\]]/gu)]
    .some(m=>m[1].toUpperCase().replace(/[^A-Z]/g,'').split('').sort().join('')===key);
}
function quizReport(text,report,source,skipped,info,copies,conflicts){
  const raw=text.split(/\r\n?|\n/);
  const warnings=report.inline.map(line=>({line,field:'options',reason:'同一行可能有多个选项，请逐项对照原件'}));
  const questions=source.map((q,i)=>{
    const {line,answerLine,endLine,labels,optionLines}=report.fields[i];
    const answer=q.correct.map(index=>labels[index]);
    const options=Object.fromEntries(labels.map((key,j)=>[key,q.options[j]]));
    const exposed=(field,at)=>warnings.push({line:at,field,reason:'疑似在作答前显示了答案'});;
    if(possibleLeak(q.stem,answer))exposed('stem',line);
    else if([...visibleText(q.stem).matchAll(/\(\s*([A-Z])\s*\)/g)].some(m=>labels.includes(m[1])))
      warnings.push({line,field:'stem',reason:'题干括号里的选项字母与答案行不同，请对照原件'});
    q.options.forEach((s,j)=>{if(possibleLeak(s,answer))exposed('options.'+labels[j],optionLines[j])});
    const sourceTitle=raw[line-1]?.trim();
    const kind=q.multiple?'multiple':'single';
    if((q.multiple&&/单选/.test(sourceTitle))||(!q.multiple&&/多选/.test(sourceTitle)))
      warnings.push({line,field:'answer',reason:'题型标注与答案个数可能不符'});
    return {index:i+1,line,answerLine,endLine,type:kind,sourceTitle,stem:q.stem,options,answer,
      answerText:answer.map(key=>options[key]),explanation:q.explanation,
      ...(copies.has(i)?{duplicateOfLine:copies.get(i)}:{})};
  });
  return {plugin:'quiz',recognized:source.length,count:info.count,skipped,duplicates:copies.size,conflicts,
    issues:[...info.issues],warnings:warnings.sort((a,b)=>a.line-b.line),questions};
}

function checkQuiz(text){return inspectQuizNote(text,'check.md').details()}
module.exports={inspectQuizNote,checkQuiz};
