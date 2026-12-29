'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQuestion, readBanks } = require('../src/bank');

const fixture = {
  questionId: 'q_1', type: 'single', stem: '最近的行星？',
  options: [{key:'B',text:'水星'}, {key:'A',text:'海王星'}],
  answers: ['B'], explanation: '水星距太阳最近。'
};
const md = (overrides = {}) => ['# 待审核的改动', '\x60\x60\x60yiji-question',
  JSON.stringify({...fixture, ...overrides}, null, 2), '\x60\x60\x60'].join('\r\n');

test('解析已保存的易记版本，答案按原选项位置对应，不依赖字母顺序', () => {
  assert.deepEqual(parseQuestion(md(), 'q.md'), {
    id: 'q_1', stem: fixture.stem, options: ['水星', '海王星'], correct: [0],
    multiple: false, explanation: fixture.explanation, path: 'q.md'
  });
  const multi = parseQuestion(md({type:'multiple', answers:['A','B']}));
  assert.equal(multi.multiple, true);
  assert.deepEqual(multi.correct, [0, 1]);
  const judge = parseQuestion(md({type:'judge', options:[{key:'对',text:'正确'},{key:'错',text:'错误'}], answers:['错']}));
  assert.equal(judge.multiple, false);
  assert.deepEqual(judge.correct, [1]);
});

test('拒绝不可判分的题目及不安全的记录键', () => {
  assert.throws(() => parseQuestion('普通笔记'));
  for (const change of [{type:'essay'}, {questionId:''}, {questionId:'__proto__'}, {stem:' '},
    {answers:[]}, {answers:['C']}, {answers:['A','B']}, {type:'multiple', answers:['A','A']},
    {options:[fixture.options[0],fixture.options[0]]}]) {
    assert.throws(() => parseQuestion(md(change)));
  }
});

test('限定题目路径，按来源题号排序，重复、损坏或无法读取的文件仅计入跳过数', async () => {
  const root = '易记题库/题目/bank_A/';
  const data = new Map([
    [root+'q_A.md', md({questionId:'q_10', sources:[{ordinal:10,label:'试题'}]})],
    [root+'q_B.md', md({questionId:'q_2', sources:[{ordinal:'2',label:'试题'}]})],
    [root+'q_C.md', md({questionId:'q_2'})],
    [root+'q_D.md', '无效'],
    [root+'q_E.md', null],
    ['易记题库/题目/bank_B/q_F.md', md({questionId:'q_3'})],
  ]);
  const touched = [];
  const result = await readBanks({
    getMarkdownFiles: () => [...data.keys(),root+'readme.md','易记题库/记录/bank_A/q_A.md',
      '其他/易记题库/题目/bank_A/q_A.md'].reverse().map(path => ({path})),
    cachedRead: async file => {
      touched.push(file.path);
      const body = data.get(file.path);
      if (body == null) throw new Error('文件已移除');
      return body;
    }
  });
  assert.deepEqual(touched.sort(), [...data.keys()].sort());
  assert.equal(result.skipped, 3);
  assert.equal(result.banks.length, 2);
  assert.equal(result.banks[0].name, '试题');
  assert.deepEqual(result.banks[0].questions.map(q=>q.id), ['q_2','q_10']);
  assert.equal(result.banks[0].questions[0].path, root+'q_B.md');
  assert.equal(result.banks[1].id, 'bank_B');
});

test('限制并发，空题库不触发读取', async () => {
  const empty = await readBanks({getMarkdownFiles:()=>[]});
  assert.deepEqual(empty, {banks:[], skipped:0});
  let active = 0, peak = 0;
  const {banks} = await readBanks({
    getMarkdownFiles: () => Array.from({length:25}, (_,i) => ({path:'易记题库/题目/test/q_'+i+'.md', i})),
    cachedRead: async file => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      return md({questionId:'q_'+file.i, stem:(25-file.i)+'、题目'});
    }
  });
  assert.ok(peak <= 8 && peak >= 1);
  assert.equal(banks[0].questions.length, 25);
  assert.equal(banks[0].questions[0].stem, '1、题目');
});
