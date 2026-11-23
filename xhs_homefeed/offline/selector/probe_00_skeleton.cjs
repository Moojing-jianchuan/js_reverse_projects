// probe_00_skeleton.cjs — 只读勘察 signer/mns_code.js 的结构骨架
// 输出：程序字面量位置、头部字节、所有长字符串字面量、`_0x30754b` 出现点
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'signer', 'mns_code.js');
const s = fs.readFileSync(SRC, 'utf8');

const out = { file: SRC, bytes: Buffer.byteLength(s), chars: s.length, lines: s.split('\n').length };

// 1) 所有单引号字符串字面量，按长度降序
const lits = [];
const re = /'((?:[^'\\]|\\.)*)'/g;
let m;
while ((m = re.exec(s))) lits.push({ at: m.index, len: m[1].length, head: m[1].slice(0, 48) });
lits.sort((a, b) => b.len - a.len);
out.topLiterals = lits.slice(0, 12);
out.literalCount = lits.length;
out.longLiteralTotal = lits.filter((l) => l.len > 1000).reduce((a, b) => a + b.len, 0);

// 2) 定位 `var __$c='...'`
const declIdx = s.indexOf("var __$c=");
const quoteIdx = s.indexOf("'", declIdx);
const endQuote = s.indexOf("'", quoteIdx + 1);
const hex = s.slice(quoteIdx + 1, endQuote);
out.program = {
  declAt: declIdx,
  hexStart: quoteIdx + 1,
  hexEnd: endQuote,
  hexLen: hex.length,
  bytes: hex.length / 2,
  head64: hex.slice(0, 64),
  tail64: hex.slice(-64),
  headerAscii: Buffer.from(hex.slice(0, 16), 'hex').toString('latin1'),
  headerHex: hex.slice(0, 16),
  isHex: /^[0-9a-fA-F]*$/.test(hex),
};
out.useSite = s.indexOf('__$c', endQuote); // 引用点
out.callSite = { at: s.indexOf("glb['_AUuXfEG27Xa3x']"), text: s.slice(s.indexOf("glb['_AUuXfEG27Xa3x']"), s.indexOf("glb['_AUuXfEG27Xa3x']") + 120) };

// 3) `_0x30754b` 全部出现点 + 前后文
const occ = [];
const re2 = /_0x30754b/g;
while ((m = re2.exec(s))) occ.push({ at: m.index, ctx: s.slice(Math.max(0, m.index - 70), m.index + 90) });
out.param30754b = occ;

// 4) 安装器赋值点
const asg = s.indexOf('glb[_0xe762c0(0x73)]');
out.installerAssign = { at: asg, text: s.slice(asg, asg + 200) };

// 5) 环境数组（调用点第二实参）
const callAt = s.indexOf("glb['_AUuXfEG27Xa3x'](__$c,");
const envText = s.slice(callAt, s.length);
out.envArrayText = envText.slice(0, envText.length);

console.log(JSON.stringify(out, null, 2));
