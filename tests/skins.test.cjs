'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {inflateSync} = require('node:zlib');
const {zip} = require('../scripts/zip.cjs');
const {createSkinStore, importId} = require('../src/skin-store');
const {createSkinTheme, skinTokens} = require('../src/skin-theme');
const {readBundle} = require('../src/skin-file');
const {presets} = require('../src/skin-presets');

const base = '.obsidian/plugins/xigai-mirror/skins';
const fixture = () => fs.readFileSync(path.join(__dirname, 'fixtures', 'blank-skins.zip'));
const json = groups => Buffer.from(JSON.stringify({version: 1, groups}));
const single = json([{name: '自选', styles: [{name: '无纹理', look: {colors: {quiz: '#aaccee'}}}]}]);

function memoryAdapter() {
  const files = new Map();
  const check = key => assert(key === base || key.startsWith(base + '/'));
  return {
    files,
    async exists(k) { check(k); return files.has(k); },
    async mkdir(k) { check(k); files.set(k, null); },
    async write(k, value) { check(k); files.set(k, value); },
    async read(k) { check(k); assert(files.has(k)); return files.get(k); },
    async remove(k) { check(k); files.delete(k); },
    async rename(k, to) {
      check(k); check(to);
      assert(files.has(k) && !files.has(to));
      files.set(to, files.get(k));
      files.delete(k);
    },
  };
}

// The fixture contains two referenced transparent images with the same basename.
// Its PNGs each have one IDAT after IHDR. Node has no browser createImageBitmap.
async function decodeBlank(data, {w, h}) {
  assert.equal(h, 1);
  assert(w === 1 || w === 2);
  const raw = Buffer.from(data);
  assert.equal(raw.toString('ascii', 37, 41), 'IDAT');
  const pixels = inflateSync(raw.subarray(41, 41 + raw.readUInt32BE(33)));
  assert.deepEqual(pixels, Buffer.alloc(1 + w * 4));
}

async function open(adapter, options = {}) {
  const store = createSkinStore({adapter, configDir: '.obsidian'}, {id: 'xigai-mirror'}, {
    decode: decodeBlank, onWarning: code => assert.fail(code), ...options,
  });
  await store.open();
  return store;
}

test('skin ZIP keeps only referenced PNGs, flattens directories and restores from its local copies', async () => {
  const adapter = memoryAdapter();
  let store = await open(adapter);
  assert.equal(adapter.files.size, 0);
  await store.choose('K');
  const input = fixture();
  const groups = await store.install(input);
  input.fill(0);
  assert.equal(store.state.selected, 'K');
  assert.deepEqual(groups.map(g => [g.name, g.styles.map(s => s.name)]), [
    ['空白测试', ['空白', '空白1', '空白3', '空白2', '空白4']],
    ['空白测试1', ['空白', '深层占位']],
    ['组1', ['样式1', '样式2']], ['组2', ['样式1']],
    ['内置皮肤1', ['空白']], ['默认1', ['空白']],
  ]);
  assert.doesNotMatch([...adapter.files.values()].join(''), /测试作者|未引用|空目录/);
  store.dispose();
  store = await open(adapter);
  assert.equal(store.state.selected, 'K');
  for (const group of groups) {
    for (const [i, style] of group.styles.entries()) {
      await store.choose(importId(group.id, i));
      assert.equal(store.active.style.name, style.name);
      assert.equal(skinTokens(store.active).kind, 'custom');
      const panel = store.active.style.look.textures?.panel;
      assert.deepEqual(Object.keys(store.active.images), panel ? [panel.file] : []);
      if (panel) {
        assert.equal(panel.opacity, 0);
        const png = Buffer.from(store.active.images[panel.file], 'base64');
        assert.equal(png.readUInt32BE(16), panel.file.includes('/甲/') ? 1 : 2);
      }
    }
  }
  await store.choose('g1-2');
  const selected = store.active;
  store.dispose();
  store = await open(adapter);
  assert.deepEqual(store.active, selected);
  const originalGroups = structuredClone(store.state.groups);
  const repeat = await store.install(fixture());
  assert.deepEqual(repeat.map(g => g.name), ['空白测试2', '空白测试3', '组3', '组4', '内置皮肤2', '默认2']);
  assert.deepEqual(store.state.groups.slice(0, 6), originalGroups);
  for (const g of repeat) await store.remove(g.id);
  assert.equal(store.state.selected, 'g1-2');
  await store.remove(1);
  assert.equal(store.state.selected, 'default');
  assert.equal(store.active, null);
  for (const g of groups.slice(1)) await store.remove(g.id);
  assert.equal(store.state.groups.length, 0);
  assert.equal(adapter.files.size, 2);
});

test('JSON imports are serialized and losing one active copy restores default without losing the others', async () => {
  const adapter = memoryAdapter();
  let store = await open(adapter);
  await Promise.all([store.install(single), store.install(single)]);
  assert.deepEqual(store.state.groups.map(g => g.name), ['自选', '自选1']);
  await store.choose('g1-0');
  assert.equal(store.active.style.look.colors.quiz, '#aaccee');
  store.dispose();
  await adapter.remove(base + '/group-1.json');
  const warnings = [];
  store = await open(adapter, {onWarning: code => warnings.push(code)});
  assert.deepEqual(warnings, ['RESTORED']);
  assert.equal(store.state.selected, 'default');
  await store.choose('g2-0');
  assert.equal(store.active.style.name, '无纹理');
});

test('skin import rejects unsupported contents before creating any files', async () => {
  const adapter = memoryAdapter();
  const store = await open(adapter);
  const pack = (name, data) => zip([['skin.json', single], [name, Buffer.from(data)]]);
  for (const [bytes, code] of [
    [json([{styles: [{look: {css: 'body{}'}}]}]), 'UNSUPPORTED_FIELD'],
    [json([{styles: [{look: {textures: {panel: {file: 'missing.png'}}}}]}]), 'MISSING_ASSET'],
    [pack('../outside.png', ''), 'PATH'],
    [pack('styles/extra.zip', fixture()), 'ZIP_FILES'],
    [pack('script.js', ''), 'ZIP_FILES'],
    [fixture().subarray(0, -4), 'DAMAGED'],
  ]) {
    await assert.rejects(store.install(bytes), {code});
  }
  assert.equal(adapter.files.size, 0);
  assert.equal(store.state.groups.length, 0);
});

test('failed catalog replacement leaves the previous selection and removes staged copies', async () => {
  const adapter = memoryAdapter();
  const store = await open(adapter);
  await store.choose('B');
  const rename = adapter.rename;
  adapter.rename = async (from, to) => {
    if (from.endsWith('/index.writing.json')) throw Error('disk full');
    await rename(from, to);
  };
  await assert.rejects(store.install(fixture()), /disk full/);
  assert.equal(store.state.groups.length, 0);
  assert(![...adapter.files.keys()].some(k => k.includes('/group-')));
  store.dispose();
  const restored = await open(adapter);
  assert.equal(restored.state.selected, 'B');
  assert.equal(restored.state.groups.length, 0);
});

test('a generated suffix on a maximum-length style name survives local validation and restart', async () => {
  const adapter = memoryAdapter();
  const name = '纸'.repeat(90);
  await assert.rejects(readBundle(json([{styles: [{name: name + '1'}]}])), {code: 'NAME'});
  const store = await open(adapter);
  await store.install(json([{styles: [{name}, {name}]}]));
  await store.choose('g1-1');
  store.dispose();
  assert.equal((await open(adapter)).active.style.name, name + '1');
});

test('a window refresh failure cannot remove skin copies after committing the catalog', async () => {
  const adapter = memoryAdapter();
  const warnings = [];
  const store = await open(adapter, {
    onChange() { throw Error('window closed'); },
    onWarning: code => warnings.push(code),
  });
  await store.install(single);
  assert.deepEqual(warnings, ['APPLY']);
  store.dispose();
  const restored = await open(adapter);
  await restored.choose('g1-0');
  assert.equal(restored.active.style.name, '无纹理');
});

test('all 15 built-ins reach both windows and leave no styles after returning to default', async () => {
  function document() {
    const props = new Map();
    return {props, body: {
      style: {setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k)},
      setAttribute: (k, v) => props.set(k, v), removeAttribute: k => props.delete(k),
    }};
  }
  const docs = [document(), document()];
  const theme = createSkinTheme({reviewDocuments: () => docs});
  const store = await open(memoryAdapter(), {onChange: theme.apply});
  assert.deepEqual(presets.map(s => s.id).sort(), Array.from('ABCDEFGHIJKLMNO'));
  for (const preset of presets) {
    await store.choose(preset.id);
    for (const doc of docs) {
      assert.equal(doc.props.get('data-xrs'), preset.id);
      assert.equal(doc.props.get('--xrs-bg'), preset.look.colors.surface);
    }
  }
  await store.choose('default');
  assert(docs.every(doc => !doc.props.size));
  await store.choose('A');
  theme.dispose();
  assert(docs.every(doc => !doc.props.size));
});
