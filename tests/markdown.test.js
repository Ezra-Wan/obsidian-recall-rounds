'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseMarkdown}=require('../src/markdown');

const simple='太阳系最大的行星？\nA 木星\nB 火星\n答案：A';
const first=text=>parseMarkdown(text,'题库/天文.md').questions[0];

test('裸题干与空格选项只需四行',()=>{
  const q=first(simple);
  assert.match(q.id,/^md-auto-/);
  assert.deepEqual(q,{id:q.id, stem:'太阳系最大的行星？', options:['木星','火星'],
    correct:[0], multiple:false, explanation:'',path:'题库/天文.md'});
});

test('编号与标题、多选、声明答案和可选解析，空行和 Windows 换行均可',()=>{
  const s=['# 单元练习','','1. 哪些是质数？','a. 2','','B、4','- C) 7','',
    '> 参考答案：c、Ａ','','> 解析：4 是合数。','## 判断：太阳是恒星。','Ａ．对','b）错','答案: a'].join('\r\n');
  const {questions,skipped}=parseMarkdown(s);
  assert.equal(skipped,0);
  assert.equal(questions.length,2);
  assert.equal(questions[0].stem,'哪些是质数？');
  assert.equal(questions[0].multiple,true);
  assert.deepEqual(questions[0].correct,[0,2]);
  assert.equal(questions[0].explanation,'4 是合数。');
  assert.equal(questions[1].stem,'判断：太阳是恒星。');
  assert.equal(questions[1].multiple,false);
  assert.deepEqual(questions[1].options,['对','错']);
  assert.deepEqual(questions[1].correct,[0]);
});

test('题序、文件路径、答案与选项顺序均不改变历史标识，选项内容用于区分同题干',()=>{
  const id=first(simple).id;
  const q=parseMarkdown('## 14、太阳系 最大的行星？\nA) 火星\nB. 木星\n答案：A\n解析：示例', '另一个目录/新题.md').questions[0];
  assert.equal(q.id,id);
  assert.notEqual(first(simple.replace('火星','土星')).id,id);
  assert.equal(first(simple.replace('？','？ ^planet-1')).id,'md-id-planet-1');
  assert.equal(first('## 新题干 ^planet-1\nA 对\nB 错\n答案:B').id,'md-id-planet-1');
});

test('错误答案、缺项、空选项、无题干和重复选项均不猜测，不污染后续有效题',()=>{
  const bad=['题目\nA. 甲\nB. 乙\n答案：C', '题目\nA. 甲\nB. 乙\n答案：', '题目\nA. 甲\nC. 丙\n答案：AC',
    '题目\nA. 甲\nA. 乙\nB. 丙\n答案：B','题目\nA. 甲\nB. 乙\n答案：AA','题目\nA. 甲\nB.\n答案：A',
    '题目\nA. 甲\nB. 乙', '题目\nA. 甲\n答案：A', 'A. 甲\nB. 乙\n答案：A'];
  for(const s of bad) {
    const result=parseMarkdown(s+'\n\n'+simple);
    assert.equal(result.skipped,1,s);
    assert.equal(result.questions.length,1,s);
    assert.equal(result.questions[0].stem,'太阳系最大的行星？');
  }
});

test('跳过 YAML、代码围栏、未关闭的围栏和纯说明段落',()=>{
  const fence='\x60\x60\x60';
  const s=['\uFEFF---',simple,'---','说明',fence+'markdown',simple,fence,'~~~',simple,'~~~',simple,fence,simple].join('\n');
  assert.deepEqual(parseMarkdown(s),parseMarkdown(simple));
});

test('中英文冒号、括号或加粗标记可独占一行，不改变题目标识或吞掉强调文本',()=>{
  const original=first(simple);
  for (const label of ['解析：','答案解析:','【解析】','【答案解析】：','**解析：**','**答案解析**：','__【解析】__']) {
    for(const space of ['','\n']){
      const q=first(simple+'\n'+label+space+'**木星**的半径更大。');
      assert.deepEqual(q,{...original,explanation:'**木星**的半径更大。'},label);
    }
  }
});

test('多行正文、逐项分析和公式可以续写，紧接的下一题正常入库',()=>{
  const body=['按半径判断','A. 木星较大。','B. 火星较小。','- 也可比较体积','- 使用公式','$$','V=\\frac{4}{3}\\pi r^3','$$'];
  for (const prefix of ['','2. ','## 2、']){
    const text=[simple,'解析：',...body,prefix+'哪些数是偶数？','','A. 2','B. 3','','C. 4','正确答案：A、C'].join('\r\n');
    const {questions,skipped}=parseMarkdown(text);
    assert.equal(skipped,0);
    assert.equal(questions.length,2);
    assert.equal(questions[0].explanation,body.join('\n'));
    assert.equal(questions[1].stem,'哪些数是偶数？');
    assert.equal(questions[1].explanation,'');
    assert.deepEqual(questions[1].correct,[0,2]);
  }
});

test('空行后引用或缩进可续段，普通正文、标题、分隔线、代码围栏会结束解析',()=>{
  for(const stop of ['\n普通笔记','## 课后资料','---','~~~md\n示例代码\n~~~']){
    const text=[simple,'> 解析：第一段','> 第二行','','> 第二段','','  第三段',stop,'解析：不应串入'].join('\n');
    assert.equal(first(text).explanation,'第一段\n第二行\n\n第二段\n\n  第三段');
  }
});

test('空解析、位置不对的解析和无效题的解析不污染前一题',()=>{
  for(const boundary of ['解析：','其他段落','---','错误题\nA 对\nB 错\n答案：C']){
    const questions=parseMarkdown([simple,boundary,'答案解析：不要误附','下一题','A 一','B 二','答案：A','【解析】本题说明'].join('\n')).questions;
    assert.equal(questions.length,2);
    assert.equal(questions[0].explanation,'');
    assert.equal(questions[1].explanation,'本题说明');
  }
});
