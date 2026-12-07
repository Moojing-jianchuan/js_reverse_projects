// probe_seg8.mjs —— 在 jsdom 里 hook 常用序列化/编码入口，抓 seg8 的明文
import { createSigner, feedParams } from './signer.mjs';

const s = createSigner({ verbose: true });
const win = s.win;

const hits = [];
const N = (v) => (typeof v === 'string' ? v.length : -1);
const push = (src, info, val) => {
  if (typeof val !== 'string') return;
  if (val.length < 60 || val.length > 4000) return;
  hits.push({ src, info, len: val.length, val });
};

// 1) JSON.stringify
const origStringify = win.JSON.stringify;
win.JSON.stringify = function (...a) {
  const r = origStringify.apply(this, a);
  push('JSON.stringify', '', r);
  return r;
};

// 2) btoa / atob
if (win.btoa) {
  const o = win.btoa;
  win.btoa = function (...a) { const r = o.apply(this, a); if (typeof r === 'string' && r.length > 5) hits.push({ src: 'btoa', info: 'enc', len: r.length, val: r }); return r; };
}

// 3) String.fromCharCode 批量调用（编码器常用）
const origFCC = win.String.fromCharCode;
win.String.fromCharCode = function (...codes) {
  const r = origFCC.apply(this, codes);
  if (r.length > 60 && r.length < 4000) hits.push({ src: 'fromCharCode', info: 'n=' + codes.length, len: r.length, val: r });
  return r;
};

// 4) Array.prototype.join（拼接长串）
const origJoin = win.Array.prototype.join;
win.Array.prototype.join = function (sep) {
  const r = origJoin.apply(this, arguments);
  if (typeof r === 'string' && r.length > 200 && r.length < 4000) {
    hits.push({ src: 'Array.join', info: 'sep=' + JSON.stringify(String(sep)), len: r.length, val: r });
  }
  return r;
};

const p = feedParams(1);
const out = s.signSync(p);
const seg = String(out.h5st).split(';');
console.log('seg8 len =', seg[7].length);
console.log('seg8 head =', seg[7].slice(0, 80));
console.log('seg4 head =', seg[3].slice(0, 40));
console.log('\n捕获到 ' + hits.length + ' 条候选字符串：\n');

// 去重 + 按长度排序
const seen = new Set();
const uniq = [];
for (const h of hits) {
  const k = h.src + ':' + h.val.slice(0, 40) + ':' + h.len;
  if (seen.has(k)) continue;
  seen.add(k);
  uniq.push(h);
}
uniq.sort((a, b) => b.len - a.len);
for (const h of uniq.slice(0, 25)) {
  console.log(`[${h.src}] ${h.info} len=${h.len}`);
  console.log('   ' + JSON.stringify(h.val.slice(0, 300)));
}
