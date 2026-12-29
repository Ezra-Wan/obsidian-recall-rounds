'use strict';
const {parsedEdit}=require('./edit')
const {defaults}=require('./groups')
const {writingParts}=require('./remark')

function checkRecall(text,matching){
 const options={...defaults,matching}
 const note=parsedEdit({s:{options,groups:{},folders:{},documents:{}}},{path:"check.md"},text)
 return recallReport(note)
}
function misplacedChoice(value){
 let fence="",first=-1,b=false
 for(const [i,raw] of value.split("\n").entries()){
  const s=raw.trim().normalize("NFKC")
  if(fence){
   if(s.length>=fence.length&&s.split("").every(ch=>ch===fence[0]))fence=""
   continue
  }
  const code=/^(\x60{3,}|~{3,})/.exec(s)
  if(code){fence=code[1];continue}
  if(/^A(?:[.、):]|\s+)\s*\S/.test(s)){first=i;b=false}
  if(first>=0&&/^B(?:[.、):]|\s+)\s*\S/.test(s))b=true
  if(b&&/^(?:参考|正确)?答案\s*:\s*[A-Z]/i.test(s))return first
 }
 return -1
}
function recallReport(note){
 const lines=note.rev.split("\n"),issues=[],warnings=[]
 let cursor=0
 const questions=note.qs.map((q,i)=>{
  while(cursor<note.entries.length&&note.entries[cursor].line<=q.line)cursor++
  const {answer}=writingParts(note,q,lines,cursor)
  const line=q.line+1
  const answerLine=answer.value.trim()?answer.start+(answer.quoted?2:1):null
  const offset=misplacedChoice(answer.value)
  if(offset>=0)warnings.push({line:answerLine+offset,field:"answer",reason:"背诵答案中疑似混入选择题"})
  if(!answer.value.trim())issues.push({line,reason:"题目下没有识别到答案"})
  if(q.conflict)issues.push({line,reason:"同一节有重名题，打卡暂停"})
  return {index:i+1,line,endLine:Math.max(line,answer.end),type:"recall",sourceTitle:lines[q.line].trim(),
   stem:q.title,answerLine,answer:answer.value}
 })
 return {plugin:"recall",recognized:questions.length,count:questions.length,issues,warnings,questions}
}

module.exports={checkRecall,recallReport};
