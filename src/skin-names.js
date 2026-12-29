'use strict';

// Allocate presentation names independently of internal storage keys.
const DEFAULT_NAME = '默认';
const BUILTIN_NAME = '内置皮肤';

function display(raw) {
  return raw.trim().normalize('NFC');
}
function key(name) {
  return display(name).replace(/[A-Z]/g, ch => ch.toLowerCase());
}

function allocator(prefix, taken = []) {
  const used = new Set(taken.map(key));
  // 同一批只增加名称。删除后下一批从实际还在的名称重建，允许补洞。
  const next = new Map();
  return function reserve(raw) {
    const base = display(raw);
    let name = base;
    if (!base || used.has(key(base))) {
      const stem = base || prefix;
      const k = key(stem);
      let n = next.get(k) ?? 1;
      do { name = stem + n++; } while (used.has(key(name)));
      next.set(k, n);
    }
    used.add(key(name));
    return name;
  };
}

function allocateStyles(styles) {
  const styleName = allocator('样式');
  return styles.map(style => ({
    ...style, original: style.name, name: styleName(style.name),
  }));
}

function allocate(groups, existing) {
  const groupName = allocator('组', [DEFAULT_NAME, BUILTIN_NAME, ...existing.map(g => g.name)]);
  return groups.map(group => ({
    original: group.name, name: groupName(group.name), styles: allocateStyles(group.styles),
  }));
}

module.exports = { DEFAULT_NAME, BUILTIN_NAME, allocateStyles, allocate };
