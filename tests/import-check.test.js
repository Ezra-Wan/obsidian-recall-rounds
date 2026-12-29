'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const entry=path.join(process.env.QUIZ_PLUGIN_DIR||path.join(__dirname,'../dist/xigai-mirror'),'main.js');
const {checkQuiz}=require('../src/quiz-check');
const mark=s=>'<!-- quiz -->\n'+s+'\n<!-- /quiz -->';
const sample=mark('Q：1. 首题？\nA. 甲\nB. 乙\nC. 丙\n答案：AC\n解析：材料\n\n---\n\nQ：2. 末题？\nA. 早\nB. 晚\n答案：B');
function cli(input,args=[],code=0,file='-'){
  const p=spawnSync(process.execPath,[entry,'--check-quiz',file,...args],{input,encoding:'utf8',timeout:6000});
  assert.ifError(p.error);assert.equal(p.stderr,'');assert.equal(p.status,code,p.stdout);
  return JSON.parse(p.stdout);
}
test('逐题结果包括原题行、实际题干、选项、答案文字和解析，查询不改变全篇数量',()=>{
  const all=cli('\uFEFF'+sample.replaceAll('\n','\r\n'),['--expect','2']);
  assert.equal(all.ok,true);assert.equal(all.count,2);assert.equal(all.returned,2);
  assert.equal(all.questions[0].stem,'首题？');assert.match(all.questions[0].sourceTitle,/1\./);
  assert.deepEqual(all.questions[0].answer,['A','C']);assert.deepEqual(all.questions[0].answerText,['甲','丙']);
  assert.equal(all.questions[0].explanation,'材料');assert.equal(all.questions[0].type,'multiple');
  const line=cli(sample,['--line','6']);
  assert.equal(line.recognized,2);assert.deepEqual(line.questions,[all.questions[0]]);
  assert.deepEqual(cli(sample,['--find','晚']).questions,[all.questions[1]]);
  assert.equal(cli(sample,['--find','不存在']).returned,0);
  const summary=cli(sample,['--summary','--expect','3'],1);
  assert.equal(summary.ok,false);assert.equal(summary.recognized,2);assert.equal(summary.questions,undefined);
  assert.match(summary.issues[0].reason,/预计 3/);
});
test('识别成功也要查已填字母和选项旁的勾，公式、代码、解析不触发',()=>{
  const input=mark('Q：填空（Ｃ、Ａ）\nA. 一\nB. 二\nC. 三 ✓\n答案：AC');
  const out=cli(input,[],1);
  assert.equal(out.recognized,1);assert.deepEqual(out.warnings.map(w=>[w.line,w.field]),[[2,'stem'],[5,'options.C']]);
  const clean=mark('Q：求 $P(B)$\n~~~\n答案：B\n~~~\nA. $f(B)$\nB. ![[答案（B）.png]]\n答案：B\n解析：就是（B）');
  assert.deepEqual(checkQuiz(clean).warnings,[]);
  assert.match(checkQuiz(mark('Q：填空（A）\nA. 一\nB. 二\n答案：B')).warnings[0].reason,/不同/);
});
test('解析失败、单行多个选项和答案冲突都能找到行号',()=>{
  const out=checkQuiz(mark('Q：合行\nA. 甲\tB. 乙\n答案：B\n---\nQ：错序\nA. 甲\nB. 乙\n答案：Z'));
  assert.equal(out.recognized,0);assert.equal(out.skipped,2);
  assert.equal(out.warnings[0].line,3);assert.ok(out.issues.some(e=>e.line===9&&e.reason.includes('不存在')));
  const other=checkQuiz(mark('Q：重复\nA. 甲\nB. 乙\n答案：A\n---\nQ：重复\nA. 乙\nB. 甲\n答案：B\n---\nQ：重复\nA. 甲\nB. 乙\n答案：B'));
  assert.equal(other.recognized,3);assert.equal(other.count,1);assert.equal(other.conflicts,1);
  assert.equal(other.questions[1].duplicateOfLine,2);assert.match(other.issues[0].reason,/第 2 行/);
});
test('只读指定文件，错误参数或无效 UTF-8 返回独立错误码',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rounds-check-'));
  t.after(()=>{fs.unlinkSync(f);fs.rmdirSync(root)});
  const f=path.join(root,'试题 1.md');fs.writeFileSync(f,sample);
  const before=fs.statSync(f);
  assert.equal(cli('',[],0,f).count,2);assert.equal(fs.readFileSync(f,'utf8'),sample);
  assert.equal(fs.statSync(f).mtimeMs,before.mtimeMs);assert.deepEqual(fs.readdirSync(root),['试题 1.md']);
  assert.match(cli(Buffer.from([0xc3,0x28]),[],2).error,/UTF-8/);
  assert.equal(cli(sample,['--line','0'],2).ok,false);
  assert.equal(cli(sample,['--summary','--find','甲'],2).ok,false);
  assert.equal(cli('',[],2,path.join(root,'没有文件.md')).ok,false);
});
