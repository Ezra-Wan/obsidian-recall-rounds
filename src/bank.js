'use strict';

// The visible Markdown can contain unconfirmed edits. Read only the revision
// that Yiji itself has accepted, without touching its database or its notes.
function decodeQuestion(markdown, path) {
  const block = /^[ \t]*\x60{3}yiji-question[ \t]*\r?\n([\s\S]*?)^[ \t]*\x60{3}[ \t]*\r?$/m.exec(markdown);
  if (!block) throw new Error('缺少易记题目区块');
  const raw = JSON.parse(block[1]);
  const text = v => typeof v === 'string' && v.trim().length > 0;
  const fail = () => { throw new Error('题目或答案格式无效'); };
  if (!raw || !text(raw.questionId) || Object.hasOwn(Object.prototype, raw.questionId)
    || !text(raw.stem) || !['single', 'multiple', 'judge'].includes(raw.type)
    || !Array.isArray(raw.options) || raw.options.length < 2
    || !Array.isArray(raw.answers) || raw.answers.length === 0) fail();

  const byKey = new Map();
  const options = raw.options.map((option, index) => {
    if (!text(option?.key) || !text(option.text) || byKey.has(option.key)) fail();
    byKey.set(option.key, index);
    return option.text.trim();
  });
  const multiple = raw.type === 'multiple';
  const correct = raw.answers.map(key => byKey.get(key));
  if (correct.includes(undefined) || new Set(correct).size !== correct.length
    || (!multiple && correct.length !== 1) || (raw.type === 'judge' && options.length !== 2)) fail();

  const source = raw.sources?.[0];
  const number = source?.ordinal;
  const ordinal = /^\d+$/.test(number) ? Number(number)
    : Number(raw.stem.match(/^\s*(\d+)[、.．]/)?.[1] ?? Infinity);
  const label = text(source?.label) ? source.label.trim() : '';
  const fileTitle = source?.file?.split?.('/').pop()?.match(/^source-[\da-f]+-[\da-f]+-(.+)\.[^.]+$/i)?.[1];
  const title = label.length > 18 && fileTitle ? fileTitle : label;
  return {
    ordinal, title,
    question: {
      id: raw.questionId, stem: raw.stem.trim(), options,
      correct: correct.sort((a, b) => a - b), multiple,
      explanation: text(raw.explanation) ? raw.explanation.trim() : '', path
    }
  };
}

function parseQuestion(markdown, path) {
  return decodeQuestion(markdown, path).question;
}

async function readBanks(vault) {
  const files = vault.getMarkdownFiles()
    .filter(file => /^易记题库\/题目\/[^/]+\/q_[^/]+\.md$/i.test(file.path))
    .sort((a, b) => a.path.localeCompare(b.path));
  const rows = new Array(files.length);
  let cursor = 0;
  async function worker() {
    while (cursor < files.length) {
      const i = cursor++;
      const file = files[i];
      try {
        rows[i] = decodeQuestion(await vault.cachedRead(file), file.path);
      } catch {
        // A damaged or disappearing file must not block the other banks.
        rows[i] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, files.length) }, worker));

  let skipped = 0;
  const grouped = new Map();
  const seen = new Set();
  for (const row of rows) {
    if (!row || seen.has(row.question.id)) {
      skipped++;
      continue;
    }
    seen.add(row.question.id);
    const bankId = row.question.path.split('/')[2];
    if (!grouped.has(bankId)) grouped.set(bankId, []);
    grouped.get(bankId).push(row);
  }
  const banks = [];
  for (const [id, items] of grouped) {
    items.sort((a, b) => a.ordinal - b.ordinal || a.question.path.localeCompare(b.question.path));
    const titles = new Set(items.map(item => item.title).filter(Boolean));
    const title = titles.size === 1 ? [...titles][0] : '';
    const name = title ? (title.length > 22 ? title.slice(0, 21) + '…' : title)
      : id.replace(/^bank_(.{8}).*$/, '题库 $1');
    banks.push({ id, name, questions: items.map(item => item.question) });
  }
  return { banks, skipped };
}

module.exports = { parseQuestion, readBanks };
