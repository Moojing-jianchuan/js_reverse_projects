// lib/env.cjs — 建一个能跑安装器的 jsdom 窗口（与 signer/jsdom_with_bc.cjs 同款补丁，纯只读复用）
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');

const JSDOM_CANDIDATES = [
  path.join(ROOT, 'harness', 'node_modules', 'jsdom'),
  path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'),
];

function loadJsdom() {
  for (const p of JSDOM_CANDIDATES) {
    if (fs.existsSync(p)) { const m = require(p); return { JSDOM: m.JSDOM, VirtualConsole: m.VirtualConsole, from: p }; }
  }
  throw new Error('jsdom 不可用：' + JSDOM_CANDIDATES.join(' | '));
}

const DEFAULT_SEEDS = () => {
  const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
  return {
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1',
    b1: st.b1,
    p1: '6',
  };
};

/**
 * @param {{seeds?:object, observeEnv?:boolean, envOverrides?:object, freeze?:boolean}} opts
 * @returns {{window:any, obs:object|null, jsdomFrom:string}}
 */
function makeWindow(opts = {}) {
  const { JSDOM, VirtualConsole, from } = loadJsdom();
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore',
    referrer: 'https://www.xiaohongshu.com/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
    virtualConsole: vc,
  });
  const w = dom.window;

  // 宽容 DOM 兜底：程序会把 DOM 方法当"能力探针"调用（如 removeChild(undefined)），
  // 真页面里这些抛错会被程序自己捕获；jsdom 抛的是 IDL 类型错，会打断编译期，故回放成"不抛"。
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const orig = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) {
      try { return orig.apply(this, a); } catch (e) { return a[1] || a[0] || null; }
    };
  }
  Object.defineProperty(w.navigator, 'userAgent', {
    get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0',
    configurable: true,
  });
  const seeds = opts.seeds || DEFAULT_SEEDS();
  for (const [k, v] of Object.entries(seeds)) { try { w.localStorage.setItem(k, v); } catch (e) {} }

  // 确定性模式：冻结随机源与时钟，让「原文 vs 改造副本」的输出可以逐字节比较
  if (opts.freeze) {
    let ctr = 0;
    w.Math.random = () => ((ctr = (ctr + 0.1337) % 1));            // 固定序列，避免常数导致的去重分支
    const NOW = 1750000000000;
    const RealDate = w.Date;
    w.Date.now = () => NOW;
    // `new Date()` 不带参时用真实系统时间 → 也必须冻结，否则两次运行不同
    w.Date = new w.Proxy(RealDate, {
      construct(t, args) { return args.length ? Reflect.construct(t, args) : Reflect.construct(t, [NOW]); },
      apply() { return new RealDate(NOW).toString(); },
    });
    try { Object.defineProperty(w, 'performance', { value: { now: () => 1.5, timeOrigin: NOW - 1000, getEntriesByType: () => [] }, configurable: true }); } catch (e) {}
  }

  const obs = opts.observeEnv ? { events: [], bySlot: {}, scopeGets: [], sets: [] } : null;
  if (obs) {
    const overrides = opts.envOverrides || {};
    const ProxyC = w.Proxy;
    w.__MNS_ENV_WRAP__ = (arr) => {
      for (const [k, v] of Object.entries(overrides)) {
        // 诊断用槽位替换（默认空）：字符串以 "js:" 开头时在窗口 realm 里求值（桩必须是窗口里的函数）
        arr[Number(k)] = typeof v === 'string' && v.startsWith('js:') ? w.eval(v.slice(3)) : v;
      }
      return new ProxyC(arr, {
        get(t, k, r) {
          if (typeof k === 'string' && /^\d+$/.test(k)) {
            const i = Number(k), v = t[i];
            const ty = v === undefined ? 'undefined' : v === null ? 'null' : typeof v;
            obs.events.push({ slot: i, type: ty, op: 'get' });
            const s = obs.bySlot[i] || (obs.bySlot[i] = { reads: 0, types: [] });
            s.reads++; if (!s.types.includes(ty)) s.types.push(ty);
          } else if (typeof k === 'string' && k[0] === '$') obs.scopeGets.push(k);
          return Reflect.get(t, k, r);
        },
        set(t, k, v, r) {
          if (typeof k === 'string' && /^\d+$/.test(k)) obs.sets.push(Number(k));
          return Reflect.set(t, k, v, r);
        },
      });
    };
  }
  return { window: w, obs, jsdomFrom: from };
}

module.exports = { makeWindow, loadJsdom, DEFAULT_SEEDS, ROOT };
