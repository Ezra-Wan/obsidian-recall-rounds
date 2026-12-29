'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseMarkdown}=require('../src/markdown');
const {mediaParts,resolveImage,createMediaRenderer}=require('../src/media');
const source='题库/章节/代数.md';

test('行内数学、块公式和两种插图逐段识别，普通符号与原文可以无损还原',()=>{
  const s='有 $x^2$ 个格子 ![[附件/图 1.png|180]]，分数 $$ \\frac{1}{3} $$ ![灰色块|90x36](../图%20(2).svg)';
  const parts=mediaParts(s);
  assert.equal(parts.map(p=>p.raw).join(''),s);
  assert.deepEqual(parts.filter(p=>p.type==='math').map(p=>[p.tex,p.display]),[['x^2',false],['\\frac{1}{3}',true]]);
  assert.deepEqual(parts.filter(p=>p.type==='image').map(p=>[p.link,p.alt,p.width,p.height]),
    [['附件/图 1.png','图 1.png',180,0],['../图 (2).svg','灰色块',90,36]]);
  const [img]=mediaParts('![选项](<../图 A.png>)');
  assert.equal(img.link,'../图 A.png');
  assert.equal(mediaParts('![](图\\(a\\).jpg "说明")')[0].link,'图(a).jpg');
  for(const raw of ['门票 $5，学生 $2','\\$x\\$','\\![[a.png]]','<img src=x>','![[未闭合','$x + 2','纯中文']){
    assert.deepEqual(mediaParts(raw),[{type:'text',raw}]);
  }
});

test('从题库笔记出发解析图片，优先同目录，其次使用库内链接，不读取外部文件',()=>{
  const files=new Set(['题库/章节/图.png','题库/图.png','图.png','附件/图.svg','插图/别名.webp']);
  const calls=[];
  const app={vault:{
    getAbstractFileByPath:path=>files.has(path)?{path}:null,
    getResourcePath:f=>'local:'+f.path},
    metadataCache:{getFirstLinkpathDest(link,src){calls.push([link,src]);return link==='别名.webp'?{path:'插图/别名.webp'}:null}}};
  for(const [link,want] of [['图.png','题库/章节/图.png'],['../图.png','题库/图.png'],
    ['/图.png','图.png'],['附件/图.svg','附件/图.svg'],['别名.webp','插图/别名.webp']]){
    assert.equal(resolveImage(app,link,source),'local:'+want);
  }
  assert.deepEqual(calls.at(-1),['别名.webp',source]);
  const n=calls.length;
  for(const link of ['//host/p.png','http://a/p.jpg','file:///c:/g.png','data:image/png','app://foo.svg',
    'C:\\外部.png','..\\外部.png','../../../outside.png','笔记.md','a.png.exe','foo.html','']){
    assert.equal(resolveImage(app,link,source),null);
  }
  assert.equal(calls.length,n);
  assert.equal(resolveImage(app,'消失.png',source),null);
});

test('图片、独立公式可接在题干和选项下一行，允许纯图选项，题号仍可固定',()=>{
  const note=['<!-- quiz -->','### 如图，求 $x$。 ^q-1','![[图 A.png|180]]','A.','![[甲.png]]',
    'B. ![乙](../乙.jpg) $b$','C.','$$','\\frac{x}{2}','$$','答案：AC','解析：见 ![[过程.png]]',
    '---','![[乙.png]]','与上图相符的是？','A. $$','x + y = 0','$$','B. $y=0$','答案：A','<!-- /quiz -->'];
  const {questions:q,skipped}=parseMarkdown(note.join('\r\n'),source);
  assert.equal(skipped,0);
  assert.equal(q.length,2);
  assert.equal(q[0].id,'md-id-q-1');
  assert.equal(q[0].stem,'如图，求 $x$。\n![[图 A.png|180]]');
  assert.deepEqual(q[0].options,['![[甲.png]]','![乙](../乙.jpg) $b$','$$\n\\frac{x}{2}\n$$']);
  assert.deepEqual(q[0].correct,[0,2]);
  assert.equal(q[0].explanation,'见 ![[过程.png]]');
  assert.equal(q[1].stem,'![[乙.png]]\n与上图相符的是？');
  assert.deepEqual(q[1].options,['$$\nx + y = 0\n$$','$y=0$']);
  assert.equal(q[1].path,source);
  assert.deepEqual(parseMarkdown(note.map(l=>'> '+l).join('\n'),source).questions,q);
});

test('无标记的旧题中，公式和图片不会被上道题的解析吞掉',()=>{
  const s=['第一题','A. A','B. B','答案：B','解析：本题说明。','另一个问题','$$',
    'x + 2 = 4','$$','A.','![[A.png]]','B. $$2$$','答案：B'].join('\n');
  const {questions,skipped}=parseMarkdown(s);
  assert.equal(skipped,0);assert.equal(questions.length,2);
  assert.equal(questions[0].explanation,'本题说明。');
  assert.equal(questions[1].stem,'另一个问题\n$$\nx + 2 = 4\n$$');
  assert.deepEqual(questions[1].options,['![[A.png]]','$$2$$']);
});

test('空选项仍作废，未闭合的公式不越过分隔线或 quiz 边界',()=>{
  const valid='第二题\nA. ![[A.png]]\nB. $y$\n答案：A';
  for(const middle of ['---','<!-- /quiz -->\n<!-- quiz -->']){
    const note=['<!-- quiz -->','半题','A. $$','x=3',middle,valid,'<!-- /quiz -->'].join('\n');
    assert.deepEqual(parseMarkdown(note).questions,parseMarkdown(valid).questions);
  }
  assert.equal(parseMarkdown('图片还没插入\nA.\nB. $2$\n答案：A').questions.length,0);
});

function node(){
  return {ownerDocument:{createElement:node},children:[],appendChild(n){this.children.push(n)},
    replaceChildren(...nodes){this.children=nodes}};
}

test('无法解析的图、加载失败、语法错误和普通文字都有可读的回退',async()=>{
  const api={renderMath(){throw Error('invalid')}};
  const app={vault:{getAbstractFileByPath:path=>({path}),getResourcePath:f=>f.path}};
  const render=createMediaRenderer(app,api),host=node();
  assert.equal(render(host,'朴素文字',source),null);
  const job=render(host,'![[A.png]] $x$ ![](https://host/x.png)',source);
  const [img,,math,,external]=host.children;
  img.children[0].onerror();
  assert.equal(await job.ready,false);
  assert.match(img.textContent,/图片不可用.*A\.png/);
  assert.match(external.textContent,/图片不可用/);
  assert.equal(math.textContent,'$x$');
  job.dispose();
});

test('翻页和关闭释放尚未完成的附件，已离开的题不再写入公式',async()=>{
  let done,renders=0;
  const wait=new Promise(resolve=>{done=resolve});
  const render=createMediaRenderer({vault:{getAbstractFileByPath:path=>({path}),getResourcePath:f=>f.path}},
    {loadMathJax:()=>wait,renderMath(){renders++;return node()}});
  const host=node(),job=render(host,'![[A.png|180]]$x$',source);
  const pic=host.children[0].children[0];
  assert.equal(pic.width,180);assert.equal(pic.draggable,false);
  job.dispose();done();
  assert.equal(await job.ready,false);
  assert.equal(renders,0);assert.equal(pic.onload,null);assert.equal(pic.onerror,null);
});

test('题干的图或公式后还能接追问，固定题号与编号边界仍正确',()=>{
  for(const part of ['![[三角形.png]]','![示意图](../附件/图.png)','$$\nx + 2 = 3\n$$']){
    const first='已知下列条件 ^stable\n'+part+'\n求 $x$ 的值。';
    const choices='\nA. $1$\nB. $2$\n答案：A';
    for(const s of [first+choices,'<!-- quiz -->\n'+first+choices+'\n<!-- /quiz -->']){
      const {questions}=parseMarkdown(s);
      assert.equal(questions.length,1);
      assert.equal(questions[0].stem,'已知下列条件\n'+part+'\n求 $x$ 的值。');
      assert.equal(questions[0].id,'md-id-stable');
    }
    assert.equal(parseMarkdown(part+'\n2. 新题目'+choices).questions[0].stem,'新题目');
    assert.equal(parseMarkdown(part+'\n### 新题目'+choices).questions[0].stem,'新题目');
  }
  assert.deepEqual(mediaParts('$$x$'),[{type:'text',raw:'$$x$'}]);
});

test('块公式自带分行，前后不多出空白行，行内公式旁仍照原文换行',async()=>{
  const host=node();
  const render=createMediaRenderer({}, {renderMath:node});
  const original='已知\n$$\nx^2=4\n$$\n求 $x$。\n可多选。';
  const job=render(host,original,source);
  assert.equal(await job.ready,true);
  assert.equal(host.children[0].textContent,'已知');
  assert.equal(host.children[2].textContent,'求 ');
  assert.equal(host.children[4].textContent,'。\n可多选。');
  assert.equal(mediaParts(original).map(p=>p.raw).join(''),original);
  job.dispose();
});

test('转义符和无效公式后紧接的图片和公式仍可解析，顺序和原文保持不变',()=>{
  const text='\\![[不显示.png]]![[图.png]]$x$ + $$y$$ ![行内](p.png)；$z $，再试 $a+b$';
  const parts=mediaParts(text);
  assert.equal(parts.map(p=>p.raw).join(''),text);
  assert.deepEqual(parts.filter(p=>p.type==='math').map(p=>p.tex),['x','y','a+b']);
  assert.deepEqual(parts.filter(p=>p.type==='image').map(p=>p.link),['图.png','p.png']);
});
