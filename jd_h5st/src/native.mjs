// native.mjs —— Function.prototype.toString 三层防御（skill: jsdom-env-patches §1）
// 目标：让 SDK 看到的宿主函数 source 与 Firefox 一致（多行 native 格式），
//       并覆盖 jsdom 里所有 accessor（getter/setter）与原型方法。
import vm from 'node:vm';

export const NATIVE_FIREFOX = (name) =>
  `function ${name}() {\n    [native code]\n}`;

/** jsdom 源码特征（第二层：正则兜底） */
const JSDOM_PATTERNS = [
  /const esValue\s*=/,
  /this\s*!==\s*null\s*&&\s*this\s*!==\s*undefined/,
  /throw new (?:globalObject\.)?TypeError\("Illegal constructor"\)/,
  /_globalProxy/,
  /_globalObject/,
  /this\[impl\]/,
  /\[jsdom\]/,
  /^\s*class\s+\w+\s*\{\s*constructor\(\)\s*\{\s*(?:const args = \[\];|throw new)/,
];

export function setupFunctionToString(win, { format = 'firefox' } = {}) {
  const Fn = win.Function;
  const proto = Fn.prototype;
  const origToString = proto.toString;
  const nativeSet = new WeakSet();
  const fmt = format === 'firefox' ? NATIVE_FIREFOX : (n) => `function ${n}() { [native code] }`;

  function markNative(fn) {
    if (typeof fn !== 'function' || nativeSet.has(fn)) return fn;
    nativeSet.add(fn);
    try {
      Object.defineProperty(fn, 'toString', {
        value: function toString() { return fmt(fn.name || ''); },
        writable: true, configurable: true,
      });
    } catch { /* ignore */ }
    return fn;
  }

  // 全局覆写 Function.prototype.toString
  const patchedToString = function toString() {
    if (nativeSet.has(this)) return fmt(this.name || '');
    let src;
    try { src = origToString.call(this); } catch { return fmt(this && this.name || ''); }
    for (const pat of JSDOM_PATTERNS) if (pat.test(src)) return fmt(this.name || '');
    return src;
  };
  try {
    Object.defineProperty(proto, 'toString', {
      value: patchedToString, writable: true, configurable: true, enumerable: false,
    });
  } catch { /* ignore */ }
  markNative(patchedToString);

  const descFn = (obj, key) => {
    let d;
    try { d = Object.getOwnPropertyDescriptor(obj, key); } catch { return; }
    if (!d) return;
    if (typeof d.value === 'function') markNative(d.value);
    if (typeof d.get === 'function') markNative(d.get);
    if (typeof d.set === 'function') markNative(d.set);
  };

  /** 扫一个对象的原型链（不触发 getter） */
  function scanChain(obj, depth) {
    let cur = obj;
    let lvl = 0;
    while (cur && lvl < depth) {
      let names;
      try { names = Object.getOwnPropertyNames(cur); } catch { break; }
      for (const k of names) descFn(cur, k);
      try { cur = Object.getPrototypeOf(cur); } catch { break; }
      lvl++;
    }
  }

  /** 扫 window 自有属性里的所有构造器原型（jsdom 的 DOM 接口都在 window 上） */
  function scanWindowInterfaces() {
    let names;
    try { names = Object.getOwnPropertyNames(win); } catch { return 0; }
    let n = 0;
    for (const k of names) {
      let d;
      try { d = Object.getOwnPropertyDescriptor(win, k); } catch { continue; }
      if (!d) continue;
      if (typeof d.get === 'function') markNative(d.get), n++;
      if (typeof d.set === 'function') markNative(d.set), n++;
      const v = d.value;
      if (typeof v !== 'function') continue;
      markNative(v); n++;
      let p;
      try { p = v.prototype; } catch { continue; }
      if (p && typeof p === 'object') { markNative(p.constructor); scanChain(p, 3); n++; }
    }
    return n;
  }

  // 根对象：window / document / navigator / 其它常用宿主对象
  const roots = [win, win.document, win.navigator, win.screen, win.location,
    win.history, win.performance, win.sessionStorage, win.localStorage, win.crypto];
  for (const r of roots) scanChain(r, 4);
  scanWindowInterfaces();
  // window 自身的 window/self/top/parent/frames accessor
  for (const k of ['window', 'self', 'top', 'parent', 'frames', 'document', 'location', 'navigator', 'screen', 'history']) descFn(win, k);
  // 再扫一遍（interface 扫描可能新增引用）
  for (const r of roots) scanChain(r, 4);

  return { markNative, nativeSet, patchedToString, format: fmt };
}

/** 引擎级 undetectable（[[IsHTMLDDA]]）：typeof x === 'undefined' 且 x == null */
export function getUndetectable() {
  try {
    // 运行期打开 natives syntax，无需重启进程（Node ≥ 16 可用）
    // eslint-disable-next-line global-require
    const v8 = globalThis.process?.getBuiltinModule?.('node:v8');
    if (v8) v8.setFlagsFromString('--allow-natives-syntax');
    return vm.runInThisContext('%GetUndetectable()');
  } catch {
    return null;
  }
}
