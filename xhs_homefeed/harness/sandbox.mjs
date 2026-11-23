// 在 jsdom 内部 vm realm 里执行 SDK，并记录：执行结果、XHR 是否被 hook、全局新增符号。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv, FEATURES } from './env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SDK_PATH = path.join(HERE, 'sdk_runtime.js');
// 用真实来源 URL 作为脚本标识：SDK 若解析 Error().stack 会看到合理来源
export const SDK_URL = 'https://as.xiaohongshu.com/api/sec/v1/scripting?platform=pc&build=6.62.0';

const ownFns = (obj) => {
  const out = {};
  for (const k of Object.getOwnPropertyNames(obj)) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(obj, k); } catch { continue; }
    if (d && typeof d.value === 'function') out[k] = d.value;
    else if (d && typeof d.get === 'function' && typeof (() => { try { return d.get.call(obj); } catch { return undefined; } })() === 'function') {
      out[k] = d.get.call(obj);
    }
  }
  return out;
};

export function describeWindow(win) {
  const keys = Object.getOwnPropertyNames(win);
  const fns = [], objs = [];
  for (const k of keys) {
    let v;
    try { v = win[k]; } catch { continue; }
    if (typeof v === 'function') fns.push({ name: k, length: v.length, src: safeSrc(v) });
    else if (v && typeof v === 'object') objs.push({ name: k, ctor: v.constructor?.name || 'null' });
  }
  return { count: keys.length, fns, objs };
}

function safeSrc(fn) {
  try {
    return String(fn).slice(0, 160).replace(/\s+/g, ' ');
  } catch { return '[unreadable]'; }
}

export function runSdk({ features = [], waitMs = 0, label = '' } = {}) {
  const env = createEnv({ features });
  const { dom, win, doc, ctx, stats } = env;

  const before = {
    xhr: ownFns(win.XMLHttpRequest?.prototype || {}),
    windowKeys: new Set(Object.getOwnPropertyNames(win)),
    windowDesc: describeWindow(win),
  };

  const source = readFileSync(SDK_PATH, 'utf8');
  const rec = { label, features, ok: false, error: null, elapsedMs: 0, defined: {}, xhrHooks: {}, addedGlobals: [], notes: [] };

  const t0 = Date.now();
  try {
    const script = new vm.Script(source, { filename: SDK_URL });
    script.runInContext(ctx, { timeout: 30000, displayErrors: true });
    rec.ok = true;
  } catch (e) {
    rec.error = {
      name: e?.name || 'Error',
      message: String(e?.message || e),
      stack: String(e?.stack || '').split('\n').slice(0, 25).join('\n'),
    };
  }
  rec.elapsedMs = Date.now() - t0;

  if (waitMs > 0) {
    const end = Date.now() + waitMs;
    while (Date.now() < end) {
      try { vm.runInContext('0', ctx); } catch {}
      const s = Date.now(); while (Date.now() - s < 5) {}
    }
  }

  // 执行后
  const w = dom.window;
  const after = { xhr: ownFns(w.XMLHttpRequest?.prototype || {}), windowKeys: new Set(Object.getOwnPropertyNames(w)), windowDesc: describeWindow(w) };

  rec.defined._webmsxyw = { present: typeof w._webmsxyw, type: typeof w._webmsxyw };
  rec.defined.selfRef = { present: typeof w.self, sameAsWindow: w.self === w };
  for (const name of ['_webmsxyw', '_xsc', 'getXSC', 'xhsCommon', '_xhsCommon', '_webmsxyw_v2', '_ds', 'getdss']) {
    if (name in w) rec.defined[name] = { present: typeof w[name] };
  }

  for (const k of ['open', 'send', 'setRequestHeader']) {
    const b = before.xhr[k], a = after.xhr[k];
    rec.xhrHooks[k] = {
      before: b ? String(b).slice(0, 80) : null,
      after: a ? String(a).slice(0, 80) : null,
      replaced: !!b && !!a && b !== a,
      added: !b && !!a,
    };
  }

  rec.addedGlobals = [...after.windowKeys].filter((k) => !before.windowKeys.has(k));
  rec.addedFns = rec.addedGlobals
    .map((k) => { try { return [k, typeof w[k], typeof w[k] === 'function' ? w[k].length : null]; } catch { return [k, '?', null]; } })
    .filter((x) => x[1] === 'function');

  rec.counters = stats.counters;
  rec.traces = stats.traces.slice(0, 60);
  rec.notes = stats.notes;

  rec.window = { fns: after.windowDesc.fns.length, objs: after.windowDesc.objs.length };
  rec.windowFns = after.windowDesc.fns;
  rec.windowObjs = after.windowDesc.objs;

  rec.env = { win: w, doc: w.document, ctx, dom, stats };
  return rec;
}

// 调用签名入口并规范化返回
export function callSigner(win, uri, payload) {
  const fn = win._webmsxyw;
  const out = { called: false, ok: false, error: null, raw: null, keys: null, xsPrefix: null, xt: null, decoded: null };
  if (typeof fn !== 'function') { out.error = '_webmsxyw 不是函数'; return out; }
  try {
    out.called = true;
    const r = fn.call(win, uri, payload);
    out.raw = r;
    const pick = (k) => (r && typeof r === 'object' ? r[k] ?? r[k.toLowerCase()] ?? null : null);
    out.keys = r && typeof r === 'object' ? Object.keys(r) : null;
    const xs = pick('X-s') ?? pick('x-s');
    const xt = pick('X-t') ?? pick('x-t');
    out.xs = xs;
    out.xt = xt;
    out.xsPrefix = typeof xs === 'string' ? xs.slice(0, 4) : null;
    out.xsLen = typeof xs === 'string' ? xs.length : 0;
    out.xtLen = typeof xt === 'string' ? String(xt).length : 0;
    out.ok = typeof xs === 'string' && xs.length > 0;
    out.decoded = typeof xs === 'string' ? tryDecodeXYW(xs) : null;
  } catch (e) {
    out.error = { name: e?.name, message: String(e?.message || e), stack: String(e?.stack || '').split('\n').slice(0, 18).join('\n') };
  }
  return out;
}

// XYW_ 信封：去掉 4 字符前缀，按标准/URL-safe base64 尝试解出 JSON
export function tryDecodeXYW(s) {
  const res = { prefix: s.slice(0, 4), attempts: [] };
  const body = s.replace(/^XYW_/, '');
  const variants = [
    ['std', body],
    ['urlsafe', body.replace(/-/g, '+').replace(/_/g, '/')],
  ];
  for (const [name, v] of variants) {
    for (const pad of [0, 1, 2, 3]) {
      const padded = v + '='.repeat(pad);
      try {
        const buf = Buffer.from(padded, 'base64');
        const txt = buf.toString('utf8');
        if (!txt) continue;
        try {
          const json = JSON.parse(txt);
          res.attempts.push({ variant: name, pad, ok: true, json });
          res.json = json;
          return res;
        } catch {
          res.attempts.push({ variant: name, pad, ok: false, preview: txt.slice(0, 120) });
        }
      } catch (e) {
        res.attempts.push({ variant: name, pad, ok: false, error: e.message });
      }
    }
  }
  return res;
}

export { FEATURES };
