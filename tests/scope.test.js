'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {allowed,includesPath,moveScope}=require('../src/scope');
const {makeLibrary,eligible}=require('../src/library');

test('学习范围默认仅包含题库文件夹及指定后缀，显式规则无法开启归档和隐藏目录',()=>{
  for(const path of ['',null,'/','/题库','题库/','题库//a.md','../a.md','归档','归档/a.md',
    '课程/归档','课程/.hidden/a.md','题库/.a.md','易记题库','课程/易记题库/a.md']){
    assert.equal(allowed(path),false,String(path));
    assert.equal(includesPath(path,{[path]:true}),false,String(path));
  }
  assert.equal(allowed('课程/我的归档'),true);
  assert.equal(includesPath('题库'),true);
  assert.equal(eligible('题库'),false);
  assert.equal(includesPath('题库/专题'),true);
  assert.equal(eligible('课程/期末.题库.MD'),true);
  assert.equal(includesPath('课程/题库/期末.md'),false);
  assert.equal(includesPath('题库草稿/期末.md'),false);
});

test('最近一级规则覆盖父级，路径按完整段匹配',()=>{
  const rules={'题库':false,'题库/专题':true,'题库/专题/草稿.md':false,'课程':true,'课程/草稿':false};
  assert.equal(includesPath('题库/试题.md',rules),false);
  assert.equal(includesPath('题库/专题/物理.md',rules),true);
  assert.equal(includesPath('题库/专题/草稿.md',rules),false);
  assert.equal(includesPath('课程/历史.md',rules),true);
  assert.equal(includesPath('课程/草稿',rules),false);
  assert.equal(includesPath('课程/草稿/历史.题库.md',rules),false);
  assert.equal(includesPath('课程/草稿二/历史.md',rules),true);
  assert.equal(includesPath('toString/a.md',{}),false);
});

test('重命名移动路径及其子项的规则与打卡信息，不修改传入对象',()=>{
  const rules={'课':true,'课/专题':false,'课程':false,'课/专题/天文.md':[1,2,3]};
  const moved=moveScope(rules,'课','新课');
  assert.deepEqual(moved,{'新课':true,'新课/专题':false,'课程':false,'新课/专题/天文.md':[1,2,3]});
  assert.deepEqual(rules['课/专题/天文.md'],[1,2,3]);
  const again=moveScope(moved,'新课/专题/天文.md','新课/天文.md');
  assert.deepEqual(again['新课/天文.md'],[1,2,3]);
  assert.equal(again['新课/专题/天文.md'],undefined);
});

test('增删范围后仅扫描选中笔记，改名后的题库移出、重开、再加入仍保留原 ID',async()=>{
  const rules={'课程':true,'课程/草稿':false,'题库':false};
  let path='课程/天文.md',cache;
  const reads=[];
  const vault={
    getMarkdownFiles:()=>[path,'题库/练习.md','课程/草稿/天文.题库.md','课程/归档/天文.md','课程/易记题库/天文.md','日志.md'].map(path=>({path})),
    cachedRead:async file=>{reads.push(file.path);return '行星？\nA 水星\nB 月球\n答案：A';}
  };
  const disk={load:async()=>cache,save:async next=>{cache=structuredClone(next)}};
  const lib=()=>makeLibrary(vault,disk,undefined,rules);
  const active=lib();
  const first=(await active.all()).banks[0];
  assert.deepEqual(reads,[path]);
  path='课程/星空.md';
  assert.equal((await active.sync()).banks[0].id,first.id);
  rules[path]=false;
  reads.length=0;
  assert.deepEqual((await active.sync()).banks,[]);
  assert.deepEqual((await lib().all()).banks,[]);
  assert.deepEqual(reads,[]);
  assert.equal(JSON.stringify(cache).includes('水星'),false);
  rules[path]=true;
  const restored=(await lib().sync()).banks[0];
  assert.equal(restored.id,first.id);
  assert.equal(restored.questions[0].id,first.questions[0].id);
  assert.deepEqual(reads,[path]);
});
