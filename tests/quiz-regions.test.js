'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseMarkdown}=require('../src/markdown');
const {makeLibrary}=require('../src/library');
const {practice}=require('../src/session');
const start='<!-- quiz -->',end='<!-- /quiz -->';
const block=(...items)=>[start,...items,end].join('\n');
const item=title=>title+'\nA 甲\nB 乙\n答案：B';
const outside=item('区域外的完整题');
const select=src=>parseMarkdown(src).questions.map(q=>q.stem);

test('区域模式覆盖整篇，包括开头、相邻块之间和结尾的完整题目',()=>{
  const text=[outside,block(item('第一题'),'解析：第一条','---',item('第二题'),'解析：第二条'),
    outside,block(item('第三题')),outside].join('\n');
  const {questions,skipped}=parseMarkdown(text);
  assert.deepEqual(questions.map(q=>q.stem),['第一题','第二题','第三题']);
  assert.deepEqual(questions.map(q=>q.explanation),['第一条','第二条','']);
  assert.equal(skipped,0);
  assert.deepEqual(select(outside+'\n'+block()+'\n'+outside),[]);
  assert.deepEqual(select([start,'---',item('题干'),'---',end].join('\n')),['题干']);
});

test('没有标记时兼容连续题目，显式分隔、题序和标记不影响题目标识',()=>{
  const a=item('单选'),b='多选\nA 甲\nB 乙\nC 丙\n答案：AC';
  const original=parseMarkdown(a+'\n'+b);
  assert.equal(original.questions.length,2);
  for(const separator of ['\n---\n','\n\n---\n\n','\n***\n','\n___\n']){
    const note=a+separator+b;
    assert.deepEqual(parseMarkdown(note),original);
    assert.deepEqual(parseMarkdown(block(note)),original);
  }
  const reordered=parseMarkdown(block(b,'---',a));
  assert.deepEqual(reordered.questions,[...original.questions].reverse());
});

test('分隔线和区域边界阻止残缺的题干、选项、答案与解析穿透',()=>{
  const partial='半道题\nA 甲\nB 乙';
  for(const [left,right] of [[partial,'答案：A'],['半道题\nA 甲','B 乙\n答案：A']]){
    for(const text of [left+'\n---\n'+right,block(left,'---',right),block(left)+'\n'+block(right)]){
      assert.deepEqual(select(text),[]);
      assert.ok(parseMarkdown(text).skipped>0);
    }
  }
  const {questions}=parseMarkdown(block(item('题一'),'---','解析：不属于题一','---',item('题二'))+'\n解析：区外');
  assert.deepEqual(questions.map(q=>q.explanation),['','']);
});

test('多段解析在标记内保留完整，结束标记和下一题前不会吃进无关内容',()=>{
  const note=[block(item('题一'),'解析：第一段。','','第二段。','- 两行','- 列表','','---',
    item('题二'),'答案解析：最后一条'), '结束标记后的普通段落',outside].join('\n');
  const {questions}=parseMarkdown(note);
  assert.deepEqual(questions.map(q=>q.explanation),['第一段。\n\n第二段。\n- 两行\n- 列表','最后一条']);
});

test('Windows 换行、BOM、引文、标签大小写和空格不影响边界',()=>{
  const text=['\uFEFF'+outside,'  <!--QUIZ-->  ','题目','A 甲','B 乙','答案:A','<!--  /quiz   -->',
    outside,'> <!-- quiz -->','> 第二题','> A 甲','> B 乙','> 答案：B','> <!-- /quiz -->',outside].join('\r\n');
  assert.deepEqual(select(text),['题目','第二题']);
});

test('YAML、反引号、波浪线、行内示例与块注释中的标签不会切换识别范围',()=>{
  const snippet=block(item('示例题'));
  const ticks='\x60\x60\x60';
  const note=['---',snippet,'---',ticks+'md',snippet,ticks,'~~~',snippet,'~~~',
    '说明中提到 \x60<!-- quiz -->\x60 不能截断题库。',
    '<!--',snippet,'-->','%%',snippet,'%%',item('真正的题')].join('\n');
  assert.deepEqual(select(note),['真正的题']);
  const real=[outside,start,item('第一题'),ticks+'md',end,outside,ticks,'---',item('第二题'),end,outside].join('\n');
  assert.deepEqual(select(real),['第一题','第二题']);
});

test('成对区域之外出现孤立或嵌套标签不会转回全篇模式，也不误收损坏区域',()=>{
  const valid=block(item('保留'));
  for(const [s,line] of [[start+'\n'+outside,1],[outside+'\n'+end,5],[block(block(outside)),2]]){
    const parsed=parseMarkdown(s);
    assert.deepEqual(parsed.questions,[]);
    assert.equal(parsed.markerErrors[0].line,line);
    assert.equal(parsed.skipped,1);
    const next=[outside,valid,s].join('\n');
    assert.deepEqual(select(next),['保留']);
  }
  assert.deepEqual(select([end,outside,valid,block(block(outside)),block(item('仍可读'))].join('\n')),['保留','仍可读']);
});

test('自动索引只留标记内题目，改名后编辑标记途中不重置题库与个人进度',async()=>{
  let path='题库/混合.md', text=outside+'\n'+item('行星'),saved;
  const vault={getMarkdownFiles:()=>[{path}],cachedRead:async()=>text};
  const disk={load:async()=>structuredClone(saved),save:async value=>{saved=structuredClone(value)}};
  const load=()=>makeLibrary(vault,disk).all();
  const initial=await load(),original=initial.banks[0].id;
  path='题库/新名.md';
  text=[outside,block(item('行星')),outside].join('\n');
  const scoped=await load(),app=practice(scoped.banks);
  assert.equal(app.bank.id,original);
  assert.equal(scoped.banks[0].questions.length,1);
  assert.equal(JSON.stringify(saved).includes('区域外'),false);
  app.choose(0);app.confirm();
  text=text.replace(end,'');
  const broken=await load();
  assert.equal(broken.banks.length,0);
  assert.match(broken.markerWarning,/新名\.md 第 5 行/);
  assert.deepEqual(saved.entries,[]);
  text=block(item('行星'));
  const restored=practice((await load()).banks,structuredClone(app.state));
  assert.equal(restored.bank.id,original);
  assert.equal(restored.run.result,'wrong');
  assert.equal(restored.wrong,1);
  text=outside+'\n'+item('行星');
  assert.equal((await load()).banks[0].questions.length,2);
});

test('大笔记中区域数量增加不改变题序、不串题',()=>{
  const rows=Array.from({length:1200},(_,i)=>outside+'\n'+block(item('条目'+i),'解析：本条'+i));
  const parsed=parseMarkdown(rows.join('\n'));
  assert.equal(parsed.questions.length,1200);
  assert.equal(parsed.skipped,0);
  assert.ok(parsed.questions.every((q,i)=>q.stem==='条目'+i&&q.explanation==='本条'+i));
});

test('混排笔记中题干可用三级标题或 Q 前缀，选择题区外保持原样',()=>{
  const text=['### 简答题',block(item('### 带标题的选择题'),'---',item('Q：普通选择题')),'Q: 另一道简答'].join('\n');
  assert.deepEqual(select(text),['带标题的选择题','普通选择题']);
});

test('只有独占一行且在代码外的分隔线才分题，行内横线、选项和原题标识不变',()=>{
  const item='哪一项是 --- ？\nA. ---\nB. --\n答案：A';
  const legacy=parseMarkdown(item).questions[0];
  assert.deepEqual(legacy.options,['---','--']);
  const parsed=parseMarkdown(block('Q：'+item,'---','Q：---','A. A','B. B','答案：B'));
  assert.deepEqual(parsed.questions[0],legacy);
  assert.equal(parsed.questions[1].stem,'---');
  assert.equal(parsed.skipped,0);
  for(const divider of ['---','----','***','___']){
    assert.equal(parseMarkdown(block('题目','A. 是',divider,'B. 否','答案：B')).questions.length,0);
  }
});

test('题干、选项与解析中的围栏保留字面量，代码不参与分题、判分或图片公式渲染',()=>{
  const {mediaParts,createMediaRenderer}=require('../src/media');
  for(const f of ['\x60\x60\x60','~~~~']){
    const data=['  print("$x$")','---','A. 伪选项','答案：Z','解析：忽略',start,end,'![[test.png]]','<img src=x>','***','___'];
    const code=[f+'js',...data,f+f[0]].join('\n');
    const text=block('Q：下列程序',code,'输出是什么？','A.',code,'B. ---','答案：AB','解析：看示例',code,'结束','---',item('下一题'));
    const {questions,skipped}=parseMarkdown(text.replaceAll('\n','\r\n'));
    assert.equal(skipped,0);
    assert.equal(questions.length,2);
    const [q,next]=questions;
    assert.equal(next.stem,'下一题');
    const raw=[f,...data,f].join('\n');
    assert.equal(q.stem,'下列程序\n'+raw+'\n输出是什么？');
    assert.deepEqual(q.options,[raw,'---']);
    assert.deepEqual(q.correct,[0,1]);
    assert.equal(q.explanation,'看示例\n'+raw+'\n结束');
    const parts=mediaParts(q.stem+'\n$x$');
    assert.deepEqual(parts.map(p=>p.type),['text','code','text','math']);
    assert.equal(parts[1].text,data.join('\n'));
    const nodes=[];
    const host={ownerDocument:{createElement:()=>({})},replaceChildren(){},appendChild(n){nodes.push(n)}};
    createMediaRenderer({},{})(host,q.options[0],'题库/代码.md');
    assert.deepEqual(nodes,[{className:'yp-literal',textContent:data.join('\n')}]);
  }
});

test('无标记代码示例、孤立围栏和缺少闭合围栏均不会成为题目',()=>{
  const code='~~~\n---\n'+item('代码')+'\n~~~';
  const sample='题干\n'+code+'\nA. 甲\nB. 乙\n答案：B';
  assert.deepEqual(select(sample),[]);
  assert.deepEqual(select(block(code)),[]);
  assert.deepEqual(select(block('Q：题干','~~~','---','A. 甲','B. 乙','答案：B')),[]);
  assert.equal(select(block(sample)).length,1);
});

test('缩进不同的代码题各有独立记录，围栏长度与普通文本多余空格不生成新题',async()=>{
  const {signature,answerKey}=require('../src/collections');
  const sample=(indent,f='~~~',stem='看 程序')=>[
    'Q：'+stem,f,'if a:','    print(a)',indent+'return',f,'A. 对','B. 错','答案：A'
  ].join('\n');
  const note=block(sample('    '),'---',sample(''),'---',sample('    ','~~~~','看  程序'));
  const {questions:[a,b,c]}=parseMarkdown(note);
  assert.notEqual(a.id,b.id);
  assert.notEqual(signature(a),signature(b));
  assert.equal(a.id,c.id);
  assert.equal(signature(a),signature(c));
  assert.notEqual(answerKey({...a,options:[a.stem]}),answerKey({...a,options:[b.stem]}));
  const vault={getMarkdownFiles:()=>[{path:'题库/程序.md'}],cachedRead:async()=>note};
  const result=await makeLibrary(vault).all();
  assert.equal(result.banks[0].questions.length,2);
  assert.equal(result.skipped,1);
});

test('误把横线写在题中会指出行号，不跨行拼题，修复后提示消失',async()=>{
  const rows=['Q：哪种符号？','---','A. 是','B. 否','答案：B','---',item('下一题')];
  const input=()=>block(...rows);
  const vault={getMarkdownFiles:()=>[{path:'题库/原题.md'}],cachedRead:async()=>input()};
  const library=makeLibrary(vault);
  const broken=await library.all();
  assert.match(broken.markerWarning,/原题\.md 第 3 行.*代码块/);
  assert.deepEqual(broken.banks[0].questions.map(q=>q.stem),['下一题']);
  rows.splice(1,1,'~~~','---','~~~');
  const fixed=await library.all();
  assert.equal(fixed.markerWarning,undefined);
  assert.equal(fixed.banks[0].questions.length,2);
  assert.equal(parseMarkdown(block('### 第一章','---','Q：'+item('题目'))).dividerIssue,undefined);
});

test('显式 Q 题干保留续行，漏分隔线时下一题不会被前面的解析或残题吞掉',()=>{
  const complete='Q：第二题\n请看下一行\n选择正确的说法\nA. 甲\nB. 乙\n答案：B';
  const rows=[item('第一题'),'解析：第一题的解析'];
  const correct=parseMarkdown(block(...rows,'---',complete));
  const missing=parseMarkdown(block(...rows,complete));
  assert.deepEqual(missing,correct);
  assert.equal(missing.questions[0].explanation,'第一题的解析');
  assert.equal(missing.questions[1].stem,'第二题\n请看下一行\n选择正确的说法');
  for(const first of ['Q：缺答案\nA. 甲\nB. 乙','Q：缺选项']){
    const parsed=parseMarkdown(block(first,complete));
    assert.equal(parsed.skipped,1);
    assert.deepEqual(parsed.questions,[correct.questions[1]]);
    assert.equal(parsed.formatIssue.line,2);
  }
  const many=Array.from({length:17},(_,i)=>String.fromCharCode(65+i)+'：'+i);
  const long=parseMarkdown(block('Q：带选项 Q 的问题',...many,'答案：Q'));
  assert.deepEqual(long.questions[0].correct,[16]);
});

test('答案或选项错误指向原文件和行号，不能把漏答案提示成误用分隔线',async()=>{
  let broken='';
  const v={getMarkdownFiles:()=>[{path:'题库/新题.md'}],cachedRead:async()=>block(broken,'---',item('保留'))};
  const lib=makeLibrary(v);
  for(const [sample,line,reason] of [
    ['Q：不完整\nA. 甲\nB. 乙',2,'缺少答案'],
    ['Q：错误\nA. 甲\nB. 乙\n答案：C',5,'不存在'],
    ['Q：错误\nA. 甲\nB. 乙\n答案：BB',5,'重复'],
    ['Q：错误\nA. 甲\nB.\n答案：B',5,'内容为空'],
    ['Q：错误\nA. 甲\nC. 丙\n答案：A',5,'连续编号']
  ]){
    broken=sample;
    const result=await lib.all();
    assert.equal(result.banks[0].questions.length,1);
    assert.equal(result.skipped,1);
    assert.ok(result.markerWarning.includes('新题.md 第 '+line+' 行'),result.markerWarning);
    assert.ok(result.markerWarning.includes(reason),result.markerWarning);
  }
  broken=item('修复');
  assert.equal((await lib.all()).markerWarning,undefined);
  assert.equal((await lib.all()).banks[0].questions.length,2);
  assert.equal(parseMarkdown('今天的笔记\nA. 一段普通文字\nB. 说明').formatIssue,undefined);
});

test('一题被分隔线切开只算漏了一题，多个片段和相邻题分别统计',()=>{
  const broken=['Q：中断','A. 甲','B. 乙','答案：B'];
  for(const divider of ['---','***','___']){
    for(const at of [1,2,3]){
      const rows=[...broken];rows.splice(at,0,divider,'');
      const x=parseMarkdown(block(...rows,'---',item('下一题')));
      assert.equal(x.skipped,1);
      assert.equal(x.dividerIssue.line,at+2);
      assert.deepEqual(x.questions.map(q=>q.stem),['下一题']);
    }
  }
  const fragments=broken.join('\n---\n');
  const x=parseMarkdown(block(fragments,'---',fragments,'---',item('最后一题')));
  assert.equal(x.skipped,2);
  assert.equal(x.dividerIssue.line,3);
  assert.deepEqual(x.questions.map(q=>q.stem),['最后一题']);
  const y=parseMarkdown(block('Q：缺答案','A. 选项','---','Q：缺选项','---',item('保留')));
  assert.equal(y.skipped,2);
  assert.equal(y.dividerIssue,undefined);
  assert.deepEqual(y.questions.map(q=>q.stem),['保留']);
});

test('背诵备注里的示例、横线和 quiz 标记不参与选择题识别',()=>{
  const remark=['> [!note]- 背诵备注','> <!-- quiz -->','> Q：示例','> A. 对','> B. 错','> 答案：A','> ---'].join('\n');
  for(const input of [item('保留'),block(item('保留'))]){
    assert.deepEqual(select([remark,'',input].join('\n')),['保留']);
  }
  assert.deepEqual(select('> [!note] 其他材料\n> 原题\n> A. 甲\n> B. 乙\n> 答案：A'),['原题']);
});
