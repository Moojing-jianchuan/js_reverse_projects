// probe_07_tail.cjs — 只读：检查容器尾部未读区是什么（是否藏着第二段程序/字符串区）
const fs = require('node:fs');
const path = require('node:path');
const { parseContainer } = require('./lib/container.cjs');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const ANCHOR = 'var __$c = ' + "'";
const a = src.indexOf(ANCHOR);
const st = a + ANCHOR.length;
const en = src.indexOf("'", st);
const hex = src.slice(st, en);
const p = parseContainer(hex);
const pc2 = p.code.hexEnd + p.consts.byteLen * 2;
const tail = hex.slice(pc2);
console.log(JSON.stringify({
  codeHexEnd: p.code.hexEnd, constsHexLen: p.consts.byteLen * 2, pc2, totalHex: hex.length,
  tailHexLen: tail.length, tailBytes: tail.length / 2,
  tailHead120: tail.slice(0, 120),
  tailAsContainer: (() => { const q = parseContainer(tail); return { ok: q.ok, reason: q.reason, totalBytes: q.totalBytes }; })(),
  magicInProgram: (() => { let n = 0, i = 0; while ((i = hex.indexOf('56544b424251464d', i)) !== -1) { n++; i += 2; } return n; })(),
  tailByteHist: (() => {
    const b = {};
    for (let k = 0; k < Math.min(4000, tail.length / 2); k++) { const v = parseInt(tail.substr(k * 2, 2), 16); b[v] = (b[v] || 0) + 1; }
    return Object.entries(b).sort((x, y) => y[1] - x[1]).slice(0, 12);
  })(),
  // 尾部按 0x6b(=xorKey) 异或后是否是可读 ASCII？
  tailXorSample: (() => {
    let s = '';
    for (let k = 0; k < 64; k++) s += String.fromCharCode(parseInt(tail.substr(k * 2, 2), 16) ^ p.header.xorKey);
    return s;
  })(),
}, null, 2));
