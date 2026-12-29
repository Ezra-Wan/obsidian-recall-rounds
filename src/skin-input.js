'use strict';

// Both containers share this allowlist. No HTML, selectors, actions or external resources.
class SkinError extends Error {
  constructor(code, at = '') {
    super(at ? code + ' @ ' + at : code);
    this.code = code;
    this.at = at;
  }
}
function requireThat(condition, code, at) {
  if (!condition) throw new SkinError(code, at);
}
const own = (obj, k) => Object.hasOwn(obj, k);
const plain = obj => obj !== null && typeof obj === 'object' && Object.getPrototypeOf(obj) === Object.prototype;
const allowed = (...options) => x => options.includes(x);
const rgb = x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const finite = Number.isFinite;
const positive = x => finite(x) && x > 0;
const nonnegative = x => finite(x) && x >= 0;
const unit = x => nonnegative(x) && x <= 1;
const flag = x => typeof x === 'boolean';
const vector = (xs, length, check) => Array.isArray(xs) && xs.length === length && Array.from(xs).every(check);

function fields(obj, keys, at) {
  requireThat(plain(obj), 'SHAPE', at);
  for (const k of Object.keys(obj)) requireThat(keys.includes(k), 'UNSUPPORTED_FIELD', at);
}
function options(obj, rules, at, required = []) {
  fields(obj, Object.keys(rules), at);
  for (const k of required) requireThat(own(obj, k), 'MISSING_FIELD', at + '.' + k);
  for (const [k, value] of Object.entries(obj)) {
    requireThat(rules[k](value), 'VALUE', at + '.' + k);
  }
}
function each(obj, keys, at, fn) {
  fields(obj, keys, at);
  for (const [k, v] of Object.entries(obj)) fn(v, at + '.' + k);
}

function nameOf(item, at) {
  if (!own(item, 'name')) return '';
  requireThat(typeof item.name === 'string' && !/[\u0000-\u001f\u007f]/u.test(item.name.trim()), 'NAME', at);
  return item.name;
}
function localPath(s, at) {
  // 这里是资源索引键，不拼接磁盘路径。拒绝路径穿越、外链及有歧义的表示。
  requireThat(typeof s === 'string' && /\.png$/i.test(s)
    && !/[\\:%?#\u0000-\u001f\u007f]/u.test(s)
    && s.split('/').every(part => part && part === part.trim() && !part.endsWith('.')), 'PATH', at);
  return s.normalize('NFC');
}

function checkMotion(m, at) {
  fields(m, ['ms', 'bezier', 'spring'], at);
  requireThat(nonnegative(m.ms) && own(m, 'bezier') !== own(m, 'spring'), 'MOTION', at);
  if (own(m, 'bezier')) {
    requireThat(vector(m.bezier, 4, finite) && unit(m.bezier[0]) && unit(m.bezier[2]), 'MOTION', at);
  } else {
    requireThat(vector(m.spring, 2, positive), 'MOTION', at);
  }
}

function checkLook(look, files, at) {
  fields(look, ['colors', 'sizes', 'gradients', 'textures', 'pattern', 'shadows', 'motion'], at);
  const refs = new Set();
  function resource(file, here) {
    const path = localPath(file, here);
    requireThat(files.has(path), 'MISSING_ASSET', here);
    refs.add(path);
  }
  if (own(look, 'colors')) options(look.colors, {
    surface: rgb, text: rgb, muted: rgb, divider: rgb, quiz: rgb, recall: rgb,
    focus: rgb, correct: rgb, wrong: rgb,
  }, at + '.colors');
  if (own(look, 'sizes')) options(look.sizes, {
    radius: nonnegative, gap: nonnegative, titleScale: positive, labelScale: positive,
    align: allowed('start', 'center', 'end'),
  }, at + '.sizes');
  if (own(look, 'gradients')) each(look.gradients, ['panel', 'key'], at + '.gradients', (gradient, here) => {
    options(gradient, { angle: finite, stops: Array.isArray }, here, ['angle', 'stops']);
    requireThat(gradient.stops.length >= 2, 'STOPS', here);
    let prior = 0;
    for (const stop of gradient.stops) {
      options(stop, { color: rgb, position: unit, opacity: unit }, here, ['color','position']);
      requireThat(stop.position >= prior, 'STOPS', here);
      prior = stop.position;
    }
  });
  if (own(look, 'textures')) each(look.textures, ['panel', 'key'], at + '.textures', (layer, here) => {
    options(layer, { file: s => typeof s === 'string', opacity: unit, tileWidth: positive }, here, ['file']);
    resource(layer.file, here);
  });
  if (own(look, 'pattern')) {
    const p = look.pattern, here = at + '.pattern';
    options(p, {
      band: s => typeof s === 'string', inks: xs => [3, 5].some(n => vector(xs, n, rgb)),
      ticks: flag, segments: flag,
    }, here);
    const preset = ['long','short','reverse','straight'].includes(p.band);
    if (own(p, 'inks')) requireThat(preset && p.inks.length === (p.band === 'straight' ? 3 : 5), 'PATTERN', here);
    if (own(p, 'band') && !preset) resource(p.band, here + '.band');
  }
  if (own(look, 'shadows')) each(look.shadows, ['panel', 'key', 'pressed'], at + '.shadows', (layers, here) => {
    requireThat(Array.isArray(layers), 'SHAPE', here);
    for (const layer of layers) options(layer, {
      color: rgb, opacity: unit, inset: flag, x: finite, y: finite, blur: nonnegative, spread: finite,
    }, here, ['color']);
  });
  if (own(look, 'motion')) each(look.motion, ['press', 'release', 'toggle'], at + '.motion', checkMotion);
  // 使用方按副本键取图。引用与索引必须同时规范化，不能只处理其中一边。
  const clean = structuredClone(look);
  for (const layer of Object.values(clean.textures ?? {})) layer.file = layer.file.normalize('NFC');
  if (clean.pattern?.band) clean.pattern.band = clean.pattern.band.normalize('NFC');
  return { look: clean, refs: [...refs] };
}

function checkBatch(input) {
  fields(input, ['via', 'author', 'assets', 'groups'], 'batch');
  requireThat(['file', 'zip'].includes(input.via), 'SOURCE', 'batch');
  if (own(input, 'author')) requireThat(typeof input.author === 'string', 'SHAPE', 'author');
  const files = new Set(), pathKeys = new Set();
  const assets = own(input, 'assets') ? input.assets : [];
  requireThat(Array.isArray(assets), 'SHAPE', 'assets');
  for (const asset of assets) {
    const path = localPath(asset, 'assets');
    const key = path.replace(/[A-Z]/g, ch => ch.toLowerCase());
    requireThat(!pathKeys.has(key), 'DUPLICATE_PATH', 'assets');
    pathKeys.add(key);
    files.add(path);
  }
  requireThat(Array.isArray(input.groups) && input.groups.length, 'EMPTY', 'groups');
  return Array.from(input.groups, (group, gi) => {
    const at = 'group[' + (gi + 1) + ']';
    fields(group, ['name', 'styles'], at);
    requireThat(Array.isArray(group.styles) && group.styles.length, 'EMPTY', at);
    const styles = Array.from(group.styles, (style, si) => {
      const here = at + '.style[' + (si + 1) + ']';
      fields(style, ['name', 'look'], here);
      const checked = checkLook(own(style, 'look') ? style.look : {}, files, here);
      return { name: nameOf(style, here), ...checked };
    });
    return { name: nameOf(group, at), styles };
  });
}

module.exports = { checkBatch, SkinError, requireThat };
