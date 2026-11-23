// 静态体检：不算执行，只看源码形状与可疑命名（不依赖 grep 正则跨行）。
import { readFileSync } from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const file = process.argv[2] || 'sdk_runtime.js';
const src = readFileSync(path.join(HERE, file), 'utf8');

console.log('file:', file, 'chars:', src.length, 'bytes:', Buffer.byteLength(src), 'lines:', src.split('\n').length);

const markers = [
  '_webmsxyw', 'webmsxyw', 'x-s-common', 'xsc', 'signSvn', 'signType', 'xhs-pc-web',
  'getComputedStyle', 'XMLHttpRequest', 'localStorage', 'window', 'document', 'navigator',
  'canvas', 'performance', 'Date.now', 'Math.random', 'fromCharCode', 'charCodeAt',
  'atob', 'btoa', 'getRandomValues', 'crypto', 'eval', 'Function(', 'setTimeout',
  'addEventListener', 'scrollTo', 'fetch', 'encodeURIComponent', 'JSON.stringify',
  'X-s', 'X-t', 'XYW_', 'XYS_', 'appId', 'sign', 'ds', 'secPoison', 'md5', 'sha',
];
const hits = markers.map((m) => {
  let c = 0, i = -1;
  while ((i = src.indexOf(m, i + 1)) !== -1) c++;
  return [m, c];
});
for (const [m, c] of hits) if (c) console.log(`  marker ${JSON.stringify(m)} x${c}`);

// 顶层结构：找 IIFE 形态与函数名
const fnNames = [...src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
const uniq = [...new Set(fnNames)];
console.log('function decls:', uniq.length, uniq.slice(0, 60).join(','));
console.log('head 400:', JSON.stringify(src.slice(0, 400)));
console.log('tail 400:', JSON.stringify(src.slice(-400)));

// 长字符串池 / 数组池
const arrPools = [...src.matchAll(/var\s+([A-Za-z_$][\w$]*)\s*=\s*\[/g)].map((m) => m[1]);
console.log('var arrays:', [...new Set(arrPools)].slice(0, 20).join(','));

// 出现的字符串字面量（前 80 个可见串）
const strs = [...src.matchAll(/"((?:[^"\\]|\\.){1,60})"/g)].map((m) => m[1]).filter((s) => /[A-Za-z\u4e00-\u9fa5]{3,}/.test(s));
const uniqStrs = [...new Set(strs)];
console.log('distinct string literals:', uniqStrs.length);
console.log('sample literals:', uniqStrs.slice(0, 80).map((s) => JSON.stringify(s)).join(' '));
