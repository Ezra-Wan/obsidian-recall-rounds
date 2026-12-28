const {test}=require('node:test')
const assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const entry=require.resolve('../main.js')
function cli(input,args=[],code=0){
 const p=spawnSync(process.execPath,[entry,'--check','-',...args],{input,encoding:'utf8',timeout:6000})
 assert.ifError(p.error)
 assert.equal(p.stderr,'')
 assert.equal(p.status,code,p.stdout)
 return JSON.parse(p.stdout)
}
test("report uses editor boundaries, preserving subheadings but excluding remarks and quiz regions",()=>{
 const input=['## Chapter','### 277、主要特点','> [!note] 背诵备注','> private','', '要点一','#### 细节','要点二',
 '<!-- quiz -->','Q：借用','A. 甲','B. 乙','答案：A','<!-- /quiz -->','### 156、主要特点',
 '> [!tip]- 展开答案','> 文字','> 第二行'].join('\r\n')
 const all=cli(input,['--expect','2'])
 assert.equal(all.recognized,2);assert.equal(all.returned,2)
 assert.equal(all.questions[0].stem,'277、主要特点')
 assert.equal(all.questions[0].answer,'要点一\n#### 细节\n要点二')
 assert.equal(all.questions[0].answerLine,6)
 assert.equal(all.questions[1].answer,'文字\n第二行')
 assert.equal(all.questions[1].answerLine,17)
 assert.doesNotMatch(JSON.stringify(all),/private|借用/)
 assert.deepEqual(cli(input,['--line','17']).questions,[all.questions[1]])
 assert.deepEqual(cli(input,['--find','细节']).questions,[all.questions[0]])
})
test("missing answers and duplicated titles remain visible for review",()=>{
 const pile=cli('### A\n### A\ntext\n## B\n### C\n',['--expect','4'],1)
 assert.equal(pile.recognized,3)
 assert.equal(pile.questions[0].answerLine,null)
 assert.deepEqual(pile.issues.filter(x=>/没有识别到答案/.test(x.reason)).map(x=>x.line),[1,5])
 assert.equal(pile.issues.filter(x=>/重名题/.test(x.reason)).length,2)
})
test("detect choices accidentally placed in recall answers without flagging literal code",()=>{
 const lines=['### 要点','正文','题目','A. 甲','B. 乙','答案：B']
 const check=cli(lines.join('\n'),[],1)
 assert.equal(check.warnings[0].line,4)
 assert.equal(check.warnings[0].field,'answer')
 assert.deepEqual(cli([...lines.slice(0,2),'~~~',...lines.slice(2),'~~~'].join('\n')).warnings,[])
})
test("custom markers are data, no settings file is needed",()=>{
 const input='## 甲\n资料\n背：乙\n正文\n#### 丙\n说明'
 const result=cli(input,['--marker','##','--marker','背：','--expect','2'])
 assert.deepEqual(result.questions.map(q=>q.stem),['甲','背：乙'])
 assert.equal(result.questions[1].answer,'正文\n#### 丙\n说明')
 const summary=cli(input,['--summary','--expect','0'])
 assert.equal(summary.questions,undefined);assert.equal(summary.recognized,0)
 assert.equal(cli(input,[],1).ok,false)
 assert.equal(cli(input,['--marker',''],2).ok,false)
})
