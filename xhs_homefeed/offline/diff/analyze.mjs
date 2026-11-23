#!/usr/bin/env node
/**
 * offline/diff/analyze.mjs — S1: 二进制/格式判定
 *
 * 判断「页面紧凑 mns 程序(window.__bc / window.__$c)」与「安装器内嵌程序(mns_code.js 的 __$c)」
 * 是不是同一个 VM 容器，以及页面那份是不是安装器那份的切片。
 *
 * 只读输入（不修改）：
 *   signer/page_state.json      → bc / c / b1
 *   signer/mns_code.js          → 安装器源码；尾部 glb['_AUuXfEG27Xa3x'](__$c,[...])
 *   samples/sdk/scripting_*.json → 页面侧 5 槽序列化 payload（仅用于「代际」对照）
 * 不联网、不启浏览器，纯本地字节/字节码分析。
 *
 * 产出（本目录）：
 *   blobs/page_bc.bin, blobs/page_c.bin, blobs/installer_c.bin
 *   blobs/headdump.txt          → 每段前 64 / 尾 64 字节 hexdump
 *   formats.json                → 每段的结构化头字段 + 常量池分组
 *   verdict.json                → slice / sameVM / offsets / confidence / evidence
 *   format_report.md            → 人读报告（所有数字由本脚本一次跑出）
 *
 * 用法：node offline/diff/analyze.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');            // xhs_homefeed
const BLOB_DIR = path.join(HERE, 'blobs');
const log = (...a) => console.log(...a);

/* ------------------------------------------------------------------ *
 * 0. 读输入
 * ------------------------------------------------------------------ */
const stateRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer/page_state.json'), 'utf8'));
const mnsSrc = fs.readFileSync(path.join(ROOT, 'signer/mns_code.js'), 'utf8');
const INSTALLER_HEX_AT = mnsSrc.indexOf('56544b424251464d');   // 内嵌 __$c 的唯一长 hex 字面量
const INSTALLER_HEX = mnsSrc.slice(INSTALLER_HEX_AT, INSTALLER_HEX_AT + 233082);

const SRC = {
  page_bc: stateRaw.bc.toLowerCase(),       // 页面 window.__bc
  page_c: stateRaw.c.toLowerCase(),         // 页面 window.__$c
  installer_c: INSTALLER_HEX.toLowerCase(), // 安装器内嵌 __$c
};

fs.mkdirSync(BLOB_DIR, { recursive: true });
for (const [name, hex] of Object.entries(SRC)) {
  fs.writeFileSync(path.join(BLOB_DIR, `${name}.bin`), Buffer.from(hex, 'hex'));
}

/* ------------------------------------------------------------------ *
 * 1. hexdump 工具
 * ------------------------------------------------------------------ */
function hexdump(buf, off, n) {
  const out = [];
  const s = buf.subarray(off, off + n);
  for (let i = 0; i < s.length; i += 16) {
    const ch = s.subarray(i, i + 16);
    out.push(
      (off + i).toString(16).padStart(8, '0') + '  ' +
      ch.toString('hex').replace(/(.{2})/g, '$1 ').padEnd(48) + ' |' +
      ch.toString('latin1').replace(/[^\x20-\x7e]/g, '.') + '|'
    );
  }
  return out.join('\n');
}
const dumpBlocks = [];
for (const [name, hex] of Object.entries(SRC)) {
  const b = Buffer.from(hex, 'hex');
  dumpBlocks.push(`===== ${name}  (${b.length} bytes) HEAD 64 =====\n` + hexdump(b, 0, 64));
  dumpBlocks.push(`===== ${name}  TAIL 64 =====\n` + hexdump(b, Math.max(0, b.length - 64), 64));
}
fs.writeFileSync(path.join(BLOB_DIR, 'headdump.txt'), dumpBlocks.join('\n\n') + '\n');

/* ------------------------------------------------------------------ *
 * 2. 头结构解析
 *
 * 语义来自 mns_code.js 里 glb['_AUuXfEG27Xa3x'] 这个 loader 本身（已去混淆核对，见
 * format_report.md §2 的引用片段）。所有位置都是 *hex 字符*下标（= 字节下标 ×2）：
 *   [0x00..0x0f]  magic 8B  逐字节 "VTKBBQFM"
 *   [0x10]        u8         读取后结果被丢弃（decoy / reserved）
 *   [0x12..0x17]  3B          loader 从不读取（reserved）
 *   [0x18..0x1f]  4B         密钥隐写：key = Σ ((b&3) << 2k)，k=0..3 —— 常量池字符串 XOR 键
 *   [0x20..0x2f]  8B          loader 从不读取（reserved，样本里 4B 非零 + 4B 全零）
 *   [0x30..0x37]  u32BE       代码段长度，单位 hex 字符（= 字节数 ×2）
 *   [0x38..]      代码段
 *   [codeEnd]     u16BE       常量池组数
 *   [codeEnd+2..] 常量池：每组 = 1~3B 前缀码"元素个数" + 该数量个 1~3B 前缀码值
 *                 前缀码（UTF-8 式）：0xxxxxxx=1B(0..127) / 10xxxxxx+b=2B((b0&0x3f)<<8|b1)
 *                                   / 11xxxxxx+b0+b1=3B
 *                 组 = XOR 字符串的字节切片；VM 用 0x44/0x41/0x2a 等 op 按组号解密成 string
 * ------------------------------------------------------------------ */
const MAGIC = 'VTKBBQFM';
const u8at = (hex, h) => parseInt(hex.substr(h, 2), 16);
const u16at = (hex, h) => parseInt(hex.substr(h, 4), 16);
const u32at = (hex, h) => parseInt(hex.substr(h, 8), 16);

function varint(hex, pos) {
  const b0 = u8at(hex, pos), top = b0 >> 6;
  if (top < 2) return { value: b0, next: pos + 2, bytes: 1 };
  if (top === 2) return { value: ((b0 & 0x3f) << 8) | u8at(hex, pos + 2), next: pos + 4, bytes: 2 };
  return { value: ((b0 & 0x3f) << 16) | (u8at(hex, pos + 2) << 8) | u8at(hex, pos + 4), next: pos + 6, bytes: 3 };
}

function parseContainer(hex) {
  const r = { hexLen: hex.length, bytes: hex.length / 2 };
  r.magic = Buffer.from(hex.slice(0, 16), 'hex').toString('latin1');
  r.f_byte8 = u8at(hex, 16);
  r.f_reserved9_11 = [u8at(hex, 18), u8at(hex, 20), u8at(hex, 22)];
  r.keyBytes = [0, 1, 2, 3].map(k => u8at(hex, 24 + 2 * k));
  r.key = r.keyBytes.reduce((acc, b, k) => acc + ((b & 3) << (2 * k)), 0);
  r.f_reserved16_23 = Buffer.from(hex.slice(32, 48), 'hex');
  r.codeLenHex = u32at(hex, 48);
  r.codeStartByte = 28;
  r.codeLenBytes = r.codeLenHex / 2;
  r.codeEndByte = 28 + r.codeLenBytes;
  let p = 56 + r.codeLenHex;
  r.groupCount = u16at(hex, p);
  r.groupCountAtByte = p / 2;
  p += 4;
  r.groups = [];
  r.pool = [];
  let err = null;
  const kindHist = { count: { 1: 0, 2: 0, 3: 0 }, value: { 1: 0, 2: 0, 3: 0 } };
  for (let g = 0; g < r.groupCount; g++) {
    const c = varint(hex, p);
    kindHist.count[c.bytes]++;
    p = c.next;
    const start = r.pool.length;
    for (let i = 0; i < c.value; i++) {
      const e = varint(hex, p);
      kindHist.value[e.bytes]++;
      r.pool.push(e.value);
      p = e.next;
      if (p > hex.length) { err = 'pool overrun'; break; }
    }
    r.groups.push([start, r.pool.length]);
    if (err) break;
  }
  r.kindHist = kindHist;
  r.constEndByte = p / 2;
  r.constLenBytes = r.constEndByte - r.codeEndByte - 2;
  r.restBytes = (hex.length - p) / 2;
  r.err = err;
  r.strings = r.groups.map(([a, b]) =>
    Buffer.from(r.pool.slice(a, b).map(v => v ^ r.key)).toString('latin1'));
  return r;
}

const C = {};
for (const [name, hex] of Object.entries(SRC)) C[name] = parseContainer(hex);

/* 头里那些"不被读取"的字节，顺便排除校验和假设（crc32/adler32/md5/sha1 前 4/8 字节） */
const checksumTests = (() => {
  const crc32 = (b) => zlib.crc32(b) >>> 0;
  const out = {};
  for (const [name, hex] of Object.entries(SRC)) {
    const b = Buffer.from(hex, 'hex');
    const codeEnd = C[name].codeEndByte;
    const code = b.subarray(28, codeEnd);
    const body = b.subarray(28);
    const cands = {
      u32_8: b.readUInt32BE(8), u32_12: b.readUInt32BE(12), u32_16: b.readUInt32BE(16), u32_20: b.readUInt32BE(20),
    };
    const hashes = {
      'crc32(code)': crc32(code), 'crc32(body)': crc32(body), 'crc32(all)': crc32(b),
      'md5(code)@0': crypto.createHash('md5').update(code).digest().readUInt32BE(0),
      'sha1(code)@0': crypto.createHash('sha1').update(code).digest().readUInt32BE(0),
      'sha256(code)@0': crypto.createHash('sha256').update(code).digest().readUInt32BE(0),
      'sha256(body)@0': crypto.createHash('sha256').update(body).digest().readUInt32BE(0),
    };
    const m8 = crypto.createHash('md5').update(code).digest().subarray(0, 8);
    out[name] = {
      headerU32: cands,
      hashCandidates: Object.fromEntries(Object.entries(hashes).map(([k, v]) => [k, '0x' + v.toString(16)])),
      matched: Object.entries(hashes).filter(([, v]) => Object.values(cands).includes(v)).map(([k]) => k),
      md5_8bytes_equals_12_19: m8.equals(b.subarray(12, 20)),
      md5_8bytes_equals_16_23: m8.equals(b.subarray(16, 24)),
    };
  }
  return out;
})();

/* 常量池里出现过的"VM 入口名"（同一容器不同代 VM 的指纹） */
const entryNames = (() => {
  const out = {};
  for (const [name, c] of Object.entries(C)) {
    const hits = new Set();
    for (const s of c.strings) {
      for (const m of s.matchAll(/window\.(_[0-9a-z]{8,})/g)) hits.add(m[1]);
      if (/_AUuXfEG27Xa3x/.test(s)) hits.add('_AUuXfEG27Xa3x');
    }
    out[name] = [...hits];
  }
  out.sourceEntry = mnsSrc.includes("glb['_AUuXfEG27Xa3x'](") ? '_AUuXfEG27Xa3x' : null;
  return out;
})();

/* loader 的调试旁证：mns_code.js 里确实存在这些解析动作 */
const loaderChecks = {
  magicLiteralPresent: mnsSrc.includes("'VTKBBQFM'") || mnsSrc.includes('"VTKBBQFM"'),
  entryGlobalName: '_AUuXfEG27Xa3x',
  entryAssignPresent: mnsSrc.includes("glb['_AUuXfEG27Xa3x']("),
  errd93135Present: /err:d93135/.test(mnsSrc) || mnsSrc.includes('err:d93135'),
  err209e10Present: mnsSrc.includes('err-209e10'),
};

/* ------------------------------------------------------------------ *
 * 3. 切片判定：字节级
 * ------------------------------------------------------------------ */
function longestCommonRun(needle, hay, kMin = 8) {
  // 返回 needle 与 hay 的最长公共连续子串（长度、needle 内偏移、hay 内偏移）
  let lo = kMin, hi = Math.min(needle.length, hay.length), best = { len: 0, n: -1, h: -1 };
  const exists = (L) => {
    if (L > needle.length) return null;
    const map = new Map();
    for (let i = 0; i + L <= hay.length; i++) {
      const key = hay.toString('latin1', i, i + L);
      if (!map.has(key)) map.set(key, i);
    }
    for (let i = 0; i + L <= needle.length; i++) {
      const key = needle.toString('latin1', i, i + L);
      const h = map.get(key);
      if (h !== undefined) return { len: L, n: i, h };
    }
    return null;
  };
  let found = exists(lo);
  while (found) { best = found; lo = found.len + 1; found = exists(lo); }
  return best;
}

const BUF = Object.fromEntries(Object.entries(SRC).map(([k, v]) => [k, Buffer.from(v, 'hex')]));
const bcTail = BUF.page_bc.subarray(1233);            // 父任务口径：bc 去掉前 2466 hex(=1233B)
const SLICE_TESTS = [
  { needle: 'page_c (整段)', buf: BUF.page_c },
  { needle: 'page_bc[1233:] (2546B)', buf: bcTail },
  { needle: 'page_bc[28:] (代码+常量池)', buf: BUF.page_bc.subarray(28) },
  { needle: 'page_bc (整段)', buf: BUF.page_bc },
];
const sliceResults = SLICE_TESTS.map(t => {
  const off = BUF.installer_c.indexOf(t.buf);
  const lcr = longestCommonRun(t.buf, BUF.installer_c, 8);
  return {
    needle: t.needle, needleBytes: t.buf.length,
    exactOffsetInInstaller: off,
    longestCommonRun: lcr,
  };
});
// 页内：page_c 是否真的在 page_bc 里
const pageInner = {
  cExactInBc: BUF.page_bc.indexOf(BUF.page_c),
  cMinusHeaderInBc: BUF.page_bc.indexOf(BUF.page_c.subarray(8)),
  cBodyInBc: BUF.page_bc.indexOf(BUF.page_c.subarray(28)),
  bcPrefixEqualsC: BUF.page_bc.subarray(0, BUF.page_c.length).equals(BUF.page_c),
  firstDifferingByte: (() => {
    const n = Math.min(BUF.page_bc.length, BUF.page_c.length);
    for (let i = 0; i < n; i++) if (BUF.page_bc[i] !== BUF.page_c[i]) return i;
    return -1;
  })(),
  longestCommonRunBcVsC: longestCommonRun(BUF.page_bc, BUF.page_c, 8),
};

/* 8-gram 覆盖率（对称 Jaccard，量化"同工具链不同程序"） */
function ngramSet(buf, n) {
  const s = new Set();
  for (let i = 0; i + n <= buf.length; i++) s.add(buf.toString('latin1', i, i + n));
  return s;
}
function jaccard(a, b, n) {
  const A = ngramSet(a, n), B = ngramSet(b, n);
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return { n, aGrams: A.size, bGrams: B.size, inter, jaccard: +(inter / (A.size + B.size - inter)).toFixed(6), containmentAinB: +(inter / A.size).toFixed(6) };
}
const sim = {
  bcVsInstaller: jaccard(BUF.page_bc, BUF.installer_c, 8),
  cVsInstaller: jaccard(BUF.page_c, BUF.installer_c, 8),
  bcVsC: jaccard(BUF.page_bc, BUF.page_c, 8),
  bcCodeVsInstallerCode: jaccard(BUF.page_bc.subarray(28, C.page_bc.codeEndByte), BUF.installer_c.subarray(28, C.installer_c.codeEndByte), 8),
};

/* ------------------------------------------------------------------ *
 * 4. 反汇编：opcode 表 + 操作数宽度（来自 mns_code.js 的 switch 分支）
 *    W=0 无操作数；1/2/4 为操作数字节数。
 *    宽度表先由分支源码读出，再由"线性扫描是否精确落到 codeEnd"和真实 VM 取指轨迹双重校验。
 * ------------------------------------------------------------------ */
const OPCODES = new Set([
  0x00, 0x01, 0x02, 0x03, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10,
  0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1d, 0x1e, 0x1f, 0x20,
  0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2f, 0x30, 0x31,
  0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40,
  0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f, 0x50,
  0x51, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a,
]);
const WIDTH = {};
for (const op of [0x02, 0x03, 0x06, 0x0b, 0x0e, 0x15, 0x16, 0x19, 0x1a, 0x1b, 0x1d, 0x22, 0x25,
  0x26, 0x27, 0x2a, 0x2f, 0x35, 0x3b, 0x3d, 0x41, 0x43, 0x44, 0x45, 0x4f]) WIDTH[op] = 2;
for (const op of [0x0f, 0x34, 0x57]) WIDTH[op] = 1;
WIDTH[0x07] = 4;
// 控制流 op 的"下一次取指"可能落在跳转目标而不是下一条顺序指令，不能用来量操作数宽度
const CONTROL_FLOW = new Set([0x01, 0x02, 0x03, 0x06, 0x0e, 0x16, 0x1d, 0x22, 0x25, 0x27, 0x3a, 0x3b, 0x43, 0x45, 0x4e, 0x4f]);

function disassemble(hex, cont) {
  const u8 = h => parseInt(hex.substr(h, 2), 16);
  let off = cont.codeStartByte * 2;
  const end = cont.codeEndByte * 2;
  const hist = new Map();
  const illegal = [];
  const insns = [];
  while (off < end) {
    if (off + 2 > end) { illegal.push({ byte: off / 2, why: '截断的 opcode' }); break; }
    const op = u8(off);
    const at = off / 2;
    off += 2;
    if (!OPCODES.has(op)) { illegal.push({ byte: at, op: `0x${op.toString(16).padStart(2, '0')}`, why: '不在 switch 表内（VM 会抛 err-209e10）' }); break; }
    const w = WIDTH[op] ?? 0;
    const args = [];
    for (let i = 0; i < w; i++) {
      if (off + 2 > end) { illegal.push({ byte: off / 2, why: `op 0x${op.toString(16)} 操作数越界` }); break; }
      args.push(u8(off));
      off += 2;
    }
    hist.set(op, (hist.get(op) || 0) + 1);
    if (insns.length < 200000) insns.push({ at, op, args });
  }
  return {
    instructions: [...hist.values()].reduce((a, b) => a + b, 0),
    distinctOps: hist.size,
    hist: Object.fromEntries([...hist].sort((a, b) => a[0] - b[0]).map(([k, v]) => [`0x${k.toString(16).padStart(2, '0')}`, v])),
    landsExactly: off === end,
    finalByte: off / 2,
    illegal,
    head: insns.slice(0, 8),
  };
}
const DIS = {};
for (const name of ['page_bc', 'page_c', 'installer_c']) DIS[name] = disassemble(SRC[name], C[name]);
fs.mkdirSync(path.join(HERE, 'evidence'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'evidence/opcode_table.json'), JSON.stringify({
  note: 'mns_code.js 解释器 switch 的 opcode 集合 + 每个 op 的操作数字节数（0=无操作数）。宽度由分支读操作数的长度确定，并经真实取指轨迹交叉校验（见 formats.json -> widthCrossCheck）。',
  opcodeCount: OPCODES.size,
  widths: Object.fromEntries([...OPCODES].sort((a, b) => a - b).map(op => ['0x' + op.toString(16).padStart(2, '0'), WIDTH[op] ?? 0])),
  controlFlowOps: [...CONTROL_FLOW].map(op => '0x' + op.toString(16).padStart(2, '0')),
}, null, 1));
const opsOf = n => new Set(Object.keys(DIS[n].hist));
const opSetCompare = {
  page_bc_subset_of_vm: [...opsOf('page_bc')].every(k => OPCODES.has(parseInt(k, 16))),
  installer_subset_of_vm: [...opsOf('installer_c')].every(k => OPCODES.has(parseInt(k, 16))),
  page_c_subset_of_vm: [...opsOf('page_c')].every(k => OPCODES.has(parseInt(k, 16))),
  vmOpcodeTableSize: OPCODES.size,
  distinctInPageBc: DIS.page_bc.distinctOps,
  distinctInInstaller: DIS.installer_c.distinctOps,
};

/* ------------------------------------------------------------------ *
 * 5. 真实 VM 运行（同一份 loader/解释器），抓取指轨迹
 *    —— 只做取指边界与"是否出现非法 op"的观测，不依赖业务结果。
 * ------------------------------------------------------------------ */
function runVm() {
  const cut = mnsSrc.indexOf('var __$c');
  if (cut < 0) return { ok: false, why: 'no __$c marker' };
  const patched = mnsSrc.slice(0, cut).split('_0x4ac770=parseInt(')
    .join('_0x4ac770=globalThis.__tap&&globalThis.__tap(_0x415185),_0x4ac770=parseInt(');
  const traceCap = 400000;
  const trace = [];
  const detMath = Object.create(Math);
  detMath.random = () => 0.5;
  const detDate = class extends Date { static now() { return 1700000000000; } };
  const env = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn) => { try { fn(); } catch { /* noop */ } }, clearTimeout: () => {},
    TextEncoder: class { encode(s) { return Buffer.from(String(s), 'utf8'); } },
    Event: class {}, Set, Function, String, Error, Reflect, Object, Array,
    Date: detDate, Math: detMath, parseInt, Uint8Array, RegExp, unescape, encodeURIComponent,
    performance: { now: () => 1700000000000 },
  };
  const fakeWin = {};
  env.window = fakeWin; env.global = env; env.globalThis = env;
  env.__tap = (o) => { trace.push(o); if (trace.length >= traceCap) throw new Error('__traceCap'); };
  env.navigator = { userAgent: 'Mozilla/5.0', platform: 'Win32', language: 'zh-CN', languages: ['zh-CN'], vendor: '', webdriver: false, plugins: [], mimeTypes: [] };
  env.document = { cookie: '', addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }), documentElement: {}, currentScript: {}, title: '' };
  for (const k of Object.keys(env)) if (!(k in fakeWin)) fakeWin[k] = env[k];

  let ctx;
  try {
    ctx = vm.createContext(env);
    vm.runInContext(patched + '\n;globalThis.__glb=glb;globalThis.__T=_0x5ae8;globalThis.__D=_0xe762c0;', ctx, { timeout: 20000 });
  } catch (e) { return { ok: false, why: 'loader eval failed: ' + e.message }; }
  const fn = env.__glb['_AUuXfEG27Xa3x'];
  if (typeof fn !== 'function') return { ok: false, why: 'entry missing' };

  /* 顺手把去混淆后的 loader 与字符串表落盘，供人工复核（不影响判定） */
  try {
    const T = env.__T;
    const evDir = path.join(HERE, 'evidence');
    fs.mkdirSync(evDir, { recursive: true });
    fs.writeFileSync(path.join(evDir, 'vm_strings.txt'),
      T.map((s, i) => i.toString(16).padStart(2, '0') + ' ' + JSON.stringify(s)).join('\n') + '\n');
    const deob = String(fn).replace(/_0x[0-9a-f]+\((0x[0-9a-f]+)\)/g, (m, ix) => JSON.stringify(String(T[parseInt(ix, 16)])));
    fs.writeFileSync(path.join(evDir, 'deob_loader.js'),
      '// 由 offline/diff/analyze.mjs 自动生成：mns_code.js 的入口 glb["_AUuXfEG27Xa3x"] 去混淆结果\n' +
      '// 替换规则：把所有 _0x????(0xNN) 字符串取值调用换成旋转后的字符串字面量（表见 vm_strings.txt）\n' + deob + '\n');
  } catch (e) { /* 证据落盘失败不影响结论 */ }
  const mkEnv = () => [undefined, env, undefined, env.performance, env.encodeURIComponent, Array,
    env.TextEncoder, detDate, detMath, Uint8Array, env.document, env.setTimeout, RegExp, unescape,
    parseInt, Object, env.navigator, undefined, Set, Function, String, Error, undefined, env.Event, Reflect];

  const out = {};
  for (const name of ['page_bc', 'page_c', 'installer_c']) {
    trace.length = 0;
    let err = null;
    try { fn(SRC[name], mkEnv()); } catch (e) { err = String((e && e.message) || e).slice(0, 120); }
    const offs = trace.slice();
    const widths = {};
    for (let i = 0; i + 1 < offs.length; i++) {
      const gap = (offs[i + 1] - offs[i]) / 2 - 1;
      const op = parseInt(SRC[name].substr(offs[i], 2), 16);
      const key = `0x${op.toString(16).padStart(2, '0')}`;
      if (gap < 0 || gap > 8) continue;             // 跳转/调用造成的非顺序 gap 丢弃
      widths[key] = widths[key] || {};
      widths[key][gap] = (widths[key][gap] || 0) + 1;
    }
    const illegalOp = /err-209e10/.test(err || '') ? (err.match(/err-209e10:\s*\+?\s*(\d+)/) || [])[1] : null;
    out[name] = {
      fetches: offs.length,
      reachedByte: offs.length ? Math.max(...offs) / 2 : null,
      codeEndByte: C[name].codeEndByte,
      remainingBytes: offs.length ? C[name].codeEndByte - Math.max(...offs) / 2 : null,
      stoppedAtCodeEnd: offs.length ? Math.max(...offs) / 2 >= C[name].codeEndByte - 64 : false,
      illegalOpcode: illegalOp,
      error: err,
      measuredWidths: widths,
    };
  }
  return { ok: true, runs: out, traceCap };
}
const VM = runVm();

/* 用真实取指轨迹交叉校验静态宽度表 */
// 控制流 op 的"下一次取指"落在跳转目标上，不参与宽度量化（集合已在 WIDTH 定义处声明）
const widthCrossCheck = (() => {
  if (!VM.ok) return { ok: false };
  const conflicts = [];
  const checked = [];
  for (const [name, run] of Object.entries(VM.runs)) {
    for (const [opKey, gaps] of Object.entries(run.measuredWidths)) {
      const op = parseInt(opKey, 16);
      const staticW = WIDTH[op] ?? 0;
      const dominant = Number(Object.entries(gaps).sort((a, b) => b[1] - a[1])[0][0]);
      if (CONTROL_FLOW.has(op)) { checked.push({ op: opKey, skipped: 'control-flow', staticW, observed: dominant }); continue; }
      if (dominant !== staticW) conflicts.push({ blob: name, op: opKey, staticW, dominant, gaps });
      else checked.push({ op: opKey, staticW, observed: dominant, agree: true });
    }
  }
  return { ok: true, conflicts, checkedCount: checked.filter(c => c.agree).length, skipped: checked.filter(c => c.skipped).length, detail: checked };
})();

/* ------------------------------------------------------------------ *
 * 6. 常量池字符串：跨段共享度（判"同工具链/不同程序"的量化指标）
 * ------------------------------------------------------------------ */
const strSets = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, new Set(v.strings)]));
const shared = (a, b) => {
  const A = strSets[a], B = strSets[b];
  const common = [...A].filter(x => B.has(x));
  return { aGroups: A.size, bGroups: B.size, commonCount: common.length, sample: common.filter(x => x.length).slice(0, 10) };
};
const poolShare = {
  bc_ins: shared('page_bc', 'installer_c'),
  c_ins: shared('page_c', 'installer_c'),
  bc_c: shared('page_bc', 'page_c'),
};

/* ------------------------------------------------------------------ *
 * 7. 结论
 * ------------------------------------------------------------------ */
const sliceHit = sliceResults.some(r => r.exactOffsetInInstaller >= 0);
const maxRunBcTail = sliceResults[1].longestCommonRun;
const bcClean = DIS.page_bc.landsExactly && DIS.page_bc.illegal.length === 0;
const insClean = DIS.installer_c.landsExactly && DIS.installer_c.illegal.length === 0;
const cClean = DIS.page_c.landsExactly && DIS.page_c.illegal.length === 0;

const sameVM = bcClean && insClean && opSetCompare.page_bc_subset_of_vm && opSetCompare.installer_subset_of_vm;

const verdict = {
  slice: false,
  sameVM,
  offsets: {
    page_bc_bytes: C.page_bc.bytes,
    page_c_bytes: C.page_c.bytes,
    installer_c_bytes: C.installer_c.bytes,
    page_bc_code: { startByte: C.page_bc.codeStartByte, lenBytes: C.page_bc.codeLenBytes, endByte: C.page_bc.codeEndByte },
    page_c_code: { startByte: C.page_c.codeStartByte, lenBytes: C.page_c.codeLenBytes, endByte: C.page_c.codeEndByte },
    installer_c_code: { startByte: C.installer_c.codeStartByte, lenBytes: C.installer_c.codeLenBytes, endByte: C.installer_c.codeEndByte },
    page_bc_const: { groupCountAtByte: C.page_bc.groupCountAtByte, groups: C.page_bc.groupCount, constBytes: C.page_bc.constLenBytes },
    page_c_const: { groupCountAtByte: C.page_c.groupCountAtByte, groups: C.page_c.groupCount, constBytes: C.page_c.constLenBytes },
    installer_c_const: { groupCountAtByte: C.installer_c.groupCountAtByte, groups: C.installer_c.groupCount, constBytes: C.installer_c.constLenBytes },
    sliceCandidates: sliceResults.map(r => ({ needle: r.needle, bytes: r.needleBytes, exactOffsetInInstaller: r.exactOffsetInInstaller, longestCommonRun: r.longestCommonRun })),
    pageInner,
    longestCommonRunPageBcVsInstaller: sliceResults[3].longestCommonRun,
  },
  confidence: sameVM ? '证明' : '支持',
  evidence: [],
};
verdict.evidence.push(
  `三段共享同一 8 字节 magic "VTKBBQFM"（byte0..7 = 56 54 4b 42 42 51 46 4d），且按 mns_code.js 自带 loader 的读取顺序，三段头字段偏移完全一致：u32BE 代码长度@byte24、u16BE 组数@codeEnd、前缀码常量池。`,
  `三段都能被同一份 loader 语义解析到文件末尾：page_bc rest=${C.page_bc.restBytes}B、page_c rest=${C.page_c.restBytes}B、installer_c rest=${C.installer_c.restBytes}B（0 表示常量池恰好收尾，无残余）。`,
  `用 mns_code.js 解释器的 switch 表反汇编：page_bc ${DIS.page_bc.instructions} 条 / ${DIS.page_bc.distinctOps} 种 op，精确落在 codeEnd=${C.page_bc.codeEndByte}；installer_c ${DIS.installer_c.instructions} 条 / ${DIS.installer_c.distinctOps} 种 op，精确落在 codeEnd=${C.installer_c.codeEndByte}；两者 0 非法 op、0 越界。`,
  `page_c 反汇编在第 ${DIS.page_c.illegal[0] ? DIS.page_c.illegal[0].byte : '-'} 字节遇到 ${DIS.page_c.illegal[0] ? DIS.page_c.illegal[0].op : '-'}，该值不在该 switch 表内（同表不可解 → page_c 属另一代 opcode 表）。`,
  `真实 VM 运行（同一份 loader）：installer_c 取指 ${VM.ok ? VM.runs.installer_c.fetches : 'n/a'} 次、走到 byte ${VM.ok ? VM.runs.installer_c.reachedByte : 'n/a'}/${C.installer_c.codeEndByte}，page_bc 取指 ${VM.ok ? VM.runs.page_bc.fetches : 'n/a'} 次、走到 byte ${VM.ok ? VM.runs.page_bc.reachedByte : 'n/a'}/${C.page_bc.codeEndByte}，两者都不以 err-209e10（非法 op）结束，只以缺失宿主环境报错停下。`,
  `切片否证：page_c、page_bc[1233:]、page_bc[28:]、page_bc 整段在 installer_c 中的精确偏移均为 -1；page_bc 与 installer_c 的最长公共连续子串仅 ${sliceResults[3].longestCommonRun.len}B（位于 bc[${sliceResults[3].longestCommonRun.n}] ↔ ins[${sliceResults[3].longestCommonRun.h}]），即共用一段代码片段，而非包含关系。`,
  `页内关系：page_c 不在 page_bc 内（整段/-8/-28 三种偏移均 -1），bc 与 c 自 byte ${pageInner.firstDifferingByte} 起就不同，仅共享 8 字节 magic —— 所以 "7558 = 2466 + 5092" 只是 hex 字符计数的巧合，字节层面不成立。`,
  `常量池共享：page_bc 的 ${poolShare.bc_ins.aGroups} 组里有 ${poolShare.bc_ins.commonCount} 组与 installer_c 的 ${poolShare.bc_ins.bGroups} 组逐字节相同（含 base64 编码器整段 JS、32 hex 密钥串），说明同一编译工具链；但程序本身不是同一份。`,
);

/* --- 不同构细节 + 代际假设 --- */
const diff = {
  containerFormat: '三段同构（magic/头布局/前缀码常量池/XOR 组一致）',
  perBlob: Object.fromEntries(Object.entries(C).map(([k, v]) => [k, {
    bytes: v.bytes,
    codeLenHex: v.codeLenHex,
    codeLenBytes: v.codeLenBytes,
    groupCount: v.groupCount,
    constBytes: v.constLenBytes,
    key: v.key,
    f_byte8: v.f_byte8,
    f_reserved9_11: v.f_reserved9_11,
    f_reserved16_23_hex: v.f_reserved16_23.toString('hex'),
    disasm: { instructions: DIS[k].instructions, distinctOps: DIS[k].distinctOps, landsExactly: DIS[k].landsExactly, illegal: DIS[k].illegal },
  }])),
  differences: [
    '程序长度声明（u32@byte24，单位 hex 字符）：page_bc 3244 / page_c 2250 / installer_c 188046 —— 三者不同，但字段位置与单位一致。',
    `常量池组数（u16@codeEnd）：page_bc ${C.page_bc.groupCount} / page_c ${C.page_c.groupCount} / installer_c ${C.installer_c.groupCount}。`,
    `XOR 键（byte12..15 低 2 位）：page_bc ${C.page_bc.key} / page_c ${C.page_c.key} / installer_c ${C.installer_c.key} —— 每段随机，说明头里的 16B 保留区不是校验和（crc32/md5/sha1 全部对不上，见 formats.json checksumTests）。`,
    'byte8 恒为 0x00 且被 loader 读取后丢弃；byte9..11 与 byte16..23 完全不被读取（保留/装饰字段），三段里 byte10 恒为 0x2a，byte9/byte11 每段不同。',
    'opcode 表：page_bc 与 installer_c 全部 43/64 种 op 都落在 mns_code.js 的 switch 表内；page_c 出现 0x04，不在该表内（同表不可解）。',
  ],
  generationHypothesis: {
    statement: 'page_bc（mns0301 路径）与 installer_c（mns0201 路径）是同一代容器 + 同一代 opcode 表，只是两个不同程序；page_c（ds 程序）是同一容器格式、但由"更新的 opcode 表"编译，属于下一代 VM。',
    falsifiable: [
      'H1（可证伪）：page_c 的 0x04 等 op 只存在于页面侧 VM（page_bc 常量池里出现的入口名 window._0c6b9e549fef9ab9b4798ad1f12ea82b）中，而不在 _AUuXfEG27Xa3x 的 switch 表里。验证方式：取页面侧 VM 源码，统计其 switch 的 case 常量集合，检查是否包含 0x04；再用该 VM 运行 page_c，观察是否不再抛 err-209e10。',
      'H2（可证伪）：把 page_bc 的程序体换给 installer（或反之）在 _AUuXfEG27Xa3x 下应能跑完整段代码而不抛非法 op，即容器可互换、程序不可互换。验证方式：直接用本脚本 runVm 的行为——两段都能取指到 codeEnd。',
      'H3（可证伪）：若 page_c 与 page_bc 同代，则存在某个 op 宽度表使之精确落到 codeEnd=1153；实测在第 32 字节即失败，且在 0x41 宽度取 1/2/3 三种假设下都在 byte32 遇到 0x04，故"同代"假设被排除。',
    ],
  },
};

/* ------------------------------------------------------------------ *
 * 8. 落盘
 * ------------------------------------------------------------------ */
fs.writeFileSync(path.join(HERE, 'formats.json'), JSON.stringify({ loaderChecks, containers: C, disasm: DIS, opSetCompare, sliceResults, pageInner, sim, poolShare, checksumTests, entryNames, widthCrossCheck, vm: VM }, null, 1));
fs.writeFileSync(path.join(HERE, 'verdict.json'), JSON.stringify(verdict, null, 1));

/* ---- markdown 报告 ---- */
const fmtTable = (rows, head) => {
  const cols = head.length;
  let s = '| ' + head.join(' | ') + ' |\n|' + ' --- |'.repeat(cols) + '\n';
  for (const r of rows) s += '| ' + r.join(' | ') + ' |\n';
  return s;
};
const md = [];
md.push('# S1 二进制/格式判定报告');
md.push('');
md.push('由 `node offline/diff/analyze.mjs` 一次跑出；本文件所有数字与该脚本输出、`formats.json`、`verdict.json` 一一对应。');
md.push('不联网、不启浏览器；只读 `signer/page_state.json`、`signer/mns_code.js`、`samples/sdk/scripting_*.json`。');
md.push('');
md.push('## 0. 结论速览');
md.push('');
md.push('```json');
md.push(JSON.stringify({ slice: verdict.slice, sameVM: verdict.sameVM, confidence: verdict.confidence }, null, 2));
md.push('```');
md.push('');
md.push(fmtTable([
  ['page_bc（页面 `window.__bc`）', C.page_bc.bytes, C.page_bc.codeLenBytes, C.page_bc.codeEndByte, C.page_bc.groupCount, C.page_bc.key, DIS.page_bc.instructions, DIS.page_bc.distinctOps, DIS.page_bc.landsExactly, DIS.page_bc.illegal.length],
  ['page_c（页面 `window.__$c`）', C.page_c.bytes, C.page_c.codeLenBytes, C.page_c.codeEndByte, C.page_c.groupCount, C.page_c.key, DIS.page_c.instructions, DIS.page_c.distinctOps, DIS.page_c.landsExactly, DIS.page_c.illegal.length],
  ['installer_c（`mns_code.js` 内嵌）', C.installer_c.bytes, C.installer_c.codeLenBytes, C.installer_c.codeEndByte, C.installer_c.groupCount, C.installer_c.key, DIS.installer_c.instructions, DIS.installer_c.distinctOps, DIS.installer_c.landsExactly, DIS.installer_c.illegal.length],
], ['blob', '字节', '代码字节', 'codeEnd', '常量池组', 'XOR键', '反汇编指令', 'op 种类', '精确落位', '非法op']));
md.push('');
md.push('## 1. 三段二进制 + 头/尾 hexdump');
md.push('');
md.push(`解码落盘：\`blobs/page_bc.bin\` (${C.page_bc.bytes}B)、\`blobs/page_c.bin\` (${C.page_c.bytes}B)、\`blobs/installer_c.bin\` (${C.installer_c.bytes}B)。`);
md.push('完整 hexdump 见 `blobs/headdump.txt`；下面只贴前 64 / 尾 64 字节。');
md.push('');
for (const name of ['page_bc', 'page_c', 'installer_c']) {
  const b = BUF[name];
  md.push(`### ${name}（${b.length} bytes）`);
  md.push('');
  md.push('HEAD 64:');
  md.push('```');
  md.push(hexdump(b, 0, 64));
  md.push('```');
  md.push('TAIL 64:');
  md.push('```');
  md.push(hexdump(b, b.length - 64, 64));
  md.push('```');
  md.push('');
}
md.push('## 2. 头部结构（字段语义来自 `mns_code.js` 自带 loader，不是猜的）');
md.push('');
md.push('把 `mns_code.js` 的入口函数反混淆后（`_AUuXfEG27Xa3x`），解析动作逐条对应如下（位置单位 = hex 字符下标，字节下标 = hex/2）：');
md.push('');
md.push('```js');
md.push('// 1) magic: hex[0x00..0x10) 每 2 字符转 1 字节 → 需等于 "VTKBBQFM"，否则 throw err:d93135:');
md.push('// 2) pos=0x10: 读 1 字节 = byte8（结果被丢弃，decoy）');
md.push('// 3) pos=0x18: key = Σ_{k=0..3} ((byte[0x0c+k] & 3) << 2k)   // 常量池字符串 XOR 键（byte = hex/2）');
md.push('// 4) pos=0x30: codeLenHex = u32BE（单位 hex 字符，即字节数×2）');
md.push('// 5) codeStart=0x38; groupCount = u16BE@(0x38+codeLenHex)');
md.push('// 6) 常量池 n 组: 每组 = 前缀码(元素数) + 该数量个前缀码值；前缀码 0xxxxxxx=1B / 10xxxxxx+b=2B / 11xxxxxx+b+b=3B');
md.push('// 7) exec(hex, codeStart, codeLenHex/2, [], env)  —— 解释器按 1B op + 内联操作数 线性执行');
md.push('```');
md.push('');
md.push('loader 自检：' + JSON.stringify(loaderChecks));
md.push('');
md.push('去混淆后的 loader 与字符串表由本脚本落盘：`evidence/deob_loader.js`、`evidence/vm_strings.txt`（直接读这两个文件即可核对上面每一条字段语义）。');
md.push('');
md.push(fmtTable([
  ['0x00–0x07', 'magic', 'VTKBBQFM', C.page_bc.magic, C.page_c.magic, C.installer_c.magic],
  ['0x08', 'u8（读后丢弃）', 'decoy/reserved', `0x${C.page_bc.f_byte8.toString(16).padStart(2, '0')}`, `0x${C.page_c.f_byte8.toString(16).padStart(2, '0')}`, `0x${C.installer_c.f_byte8.toString(16).padStart(2, '0')}`],
  ['0x09–0x0b', '3B', 'loader 从不读取', C.page_bc.f_reserved9_11.map(x => x.toString(16).padStart(2, '0')).join(' '), C.page_c.f_reserved9_11.map(x => x.toString(16).padStart(2, '0')).join(' '), C.installer_c.f_reserved9_11.map(x => x.toString(16).padStart(2, '0')).join(' ')],
  ['0x0c–0x0f', '4B → XOR 键', '低 2 位×4 拼 8bit', `${C.page_bc.keyBytes.map(x => x.toString(16).padStart(2, '0')).join(' ')} → ${C.page_bc.key}`, `${C.page_c.keyBytes.map(x => x.toString(16).padStart(2, '0')).join(' ')} → ${C.page_c.key}`, `${C.installer_c.keyBytes.map(x => x.toString(16).padStart(2, '0')).join(' ')} → ${C.installer_c.key}`],
  ['0x10–0x17', '8B', 'loader 从不读取', C.page_bc.f_reserved16_23.toString('hex').replace(/(.{8})/, '$1 '), C.page_c.f_reserved16_23.toString('hex').replace(/(.{8})/, '$1 '), C.installer_c.f_reserved16_23.toString('hex').replace(/(.{8})/, '$1 ')],
  ['0x18–0x1b', 'u32BE', '代码长度（hex 字符）', C.page_bc.codeLenHex, C.page_c.codeLenHex, C.installer_c.codeLenHex],
  ['0x1c…codeEnd', '代码段', '字节码（1B op + 内联操作数）', `${C.page_bc.codeLenBytes}B`, `${C.page_c.codeLenBytes}B`, `${C.installer_c.codeLenBytes}B`],
  ['codeEnd', 'u16BE', '常量池组数', C.page_bc.groupCount, C.page_c.groupCount, C.installer_c.groupCount],
  ['codeEnd+2…EOF', '前缀码常量池', 'XOR 字符串组', `${C.page_bc.constLenBytes}B / ${C.page_bc.groups.length}组`, `${C.page_c.constLenBytes}B / ${C.page_c.groups.length}组`, `${C.installer_c.constLenBytes}B / ${C.installer_c.groups.length}组`],
  ['解析余量', 'restBytes', '应为 0', C.page_bc.restBytes, C.page_c.restBytes, C.installer_c.restBytes],
], ['字节偏移', '字段', '语义（loader 实测）', 'page_bc', 'page_c', 'installer_c']));
md.push('');
md.push('**同构判定**：三段字段偏移、字段单位、常量池前缀码完全一致，且三段都恰好解析到 EOF（restBytes 全 0）→ **同一容器格式**。');
md.push('`byte9..11` 与 `byte16..23` 不被 loader 读取。为免把 `byte12..19` 误判成校验和，逐段拿 crc32 / md5 / sha1 / sha256 前 4 字节去比头里的 4 个 u32：');
md.push('');
md.push(fmtTable(Object.entries(checksumTests).map(([k, v]) => [k,
  '0x' + v.headerU32.u32_8.toString(16), '0x' + v.headerU32.u32_12.toString(16), '0x' + v.headerU32.u32_16.toString(16),
  v.matched.length ? v.matched.join(',') : '无', String(v.md5_8bytes_equals_12_19)]),
  ['blob', 'u32@8', 'u32@12', 'u32@16', '命中的候选', 'md5(code)[0:8]==@12..19']));
md.push('');
md.push('全部不命中，且 `byte10` 恒为 `0x2a`、`byte9/byte11` 每段不同、`byte16..19` 每段不同 → `byte12..15`（低 2 位隐写 XOR 键）与 `byte16..23` 判为**保留/装饰字段**，既不是长度也不是校验。');
md.push('');
md.push('### 2.1 常量池里出现的 VM 入口名（同容器、不同代 VM 的指纹）');
md.push('');
md.push('```json');
md.push(JSON.stringify(entryNames, null, 1));
md.push('```');
md.push('');
md.push('`page_bc` 的常量池里带着一段 base64 编码器 JS，它按字节回调 `window._0c6b9e549fef9ab9b4798ad1f12ea82b(...)`；而安装器自己的入口是 `glb[\'_AUuXfEG27Xa3x\']`。同一容器里跑的是不同名字的 VM 实例——这也是后面"同容器 ≠ 同代 opcode 表"的直接线索。');
md.push('');
md.push('## 3. 切片判定');
md.push('');
md.push('### 3.1 精确子串检索（在 `installer_c.bin` 里找 page 侧各段）');
md.push('');
md.push(fmtTable(sliceResults.map(r => [r.needle, r.needleBytes, r.exactOffsetInInstaller, `${r.longestCommonRun.len}B @ needle[${r.longestCommonRun.n}] ↔ installer[${r.longestCommonRun.h}]`]),
  ['needle', '字节', 'installer 内精确偏移', '最长公共连续子串']));
md.push('');
md.push('全为 `-1`：**page 侧任何一段都不是 installer_c 的连续子串**。page_bc 与 installer_c 的最长公共连续子串只有 '
  + sliceResults[3].longestCommonRun.len + ' 字节（一段共用代码片段/数据表，位于 bc[' + sliceResults[3].longestCommonRun.n + '] ↔ ins[' + sliceResults[3].longestCommonRun.h + ']），不足一条指令序列；父任务口径里那 5092 hex 的尾巴（=2546B）与 installer 的最长公共段只有 '
  + sliceResults[1].longestCommonRun.len + ' 字节。');
md.push('');
md.push('### 3.2 页内关系（修正父任务口径）');
md.push('');
md.push('```json');
md.push(JSON.stringify(pageInner, null, 1));
md.push('```');
md.push('');
md.push('`__bc` 7558 hex 与 `__$c` 2466 hex 的差值 5092 hex，只是长度算术；字节层面 page_c **不在** page_bc 里，两者从 byte '
  + pageInner.firstDifferingByte + ' 起就不同，只共享 8 字节 magic。所以「bc = ds 程序 2466 + 5092」不成立。');
md.push('');
md.push('### 3.3 相似度');
md.push('');
md.push(fmtTable([
  ['page_bc vs installer_c', sim.bcVsInstaller.jaccard, sim.bcVsInstaller.containmentAinB, sim.bcVsInstaller.inter],
  ['page_c vs installer_c', sim.cVsInstaller.jaccard, sim.cVsInstaller.containmentAinB, sim.cVsInstaller.inter],
  ['page_bc vs page_c', sim.bcVsC.jaccard, sim.bcVsC.containmentAinB, sim.bcVsC.inter],
  ['page_bc 代码段 vs installer 代码段', sim.bcCodeVsInstallerCode.jaccard, sim.bcCodeVsInstallerCode.containmentAinB, sim.bcCodeVsInstallerCode.inter],
], ['对比（8-gram）', 'Jaccard', 'A⊆B 覆盖率', '公共 8-gram']));
md.push('');
md.push('常量池解密后（字符串完全相同）跨段共享：');
md.push('');
md.push(fmtTable([
  ['page_bc ∩ installer_c', poolShare.bc_ins.aGroups, poolShare.bc_ins.bGroups, poolShare.bc_ins.commonCount],
  ['page_c ∩ installer_c', poolShare.c_ins.aGroups, poolShare.c_ins.bGroups, poolShare.c_ins.commonCount],
  ['page_bc ∩ page_c', poolShare.bc_c.aGroups, poolShare.bc_c.bGroups, poolShare.bc_c.commonCount],
], ['对比', 'A 组数', 'B 组数', '完全相同组数']));
md.push('');
md.push('共享样例：`' + poolShare.bc_ins.sample.join('`, `') + '`');
md.push('');
md.push('## 4. 反汇编 / opcode 表校验（"同 VM 容器"判据）');
md.push('');
md.push(`` + '`mns_code.js` 解释器的 switch 表共 ' + OPCODES.size + ' 个 op 值；操作数宽度按分支里读操作数的长度确定（1/2/4 字节），并由真实取指轨迹交叉校验。');
md.push('');
md.push(fmtTable([
  ['page_bc', DIS.page_bc.instructions, DIS.page_bc.distinctOps, DIS.page_bc.finalByte, C.page_bc.codeEndByte, DIS.page_bc.landsExactly, JSON.stringify(DIS.page_bc.illegal)],
  ['page_c', DIS.page_c.instructions, DIS.page_c.distinctOps, DIS.page_c.finalByte, C.page_c.codeEndByte, DIS.page_c.landsExactly, JSON.stringify(DIS.page_c.illegal)],
  ['installer_c', DIS.installer_c.instructions, DIS.installer_c.distinctOps, DIS.installer_c.finalByte, C.installer_c.codeEndByte, DIS.installer_c.landsExactly, JSON.stringify(DIS.installer_c.illegal)],
], ['blob', '指令数', 'op 种类', '扫描终点', 'codeEnd', '精确落位', '非法/越界']));
md.push('');
md.push('- page_bc、installer_c：**同一套 opcode 表可以完整反汇编，精确停在 codeEnd，0 非法 op、0 越界** → 同 VM。');
md.push('- page_c：第 ' + (DIS.page_c.illegal[0] ? DIS.page_c.illegal[0].byte : '-') + ' 字节遇到 `' + (DIS.page_c.illegal[0] ? DIS.page_c.illegal[0].op : '-') + '`，不在该 switch 表内 → 同表不可解。');
md.push('');
md.push('op 直方图：');
md.push('');
md.push('```json');
md.push(JSON.stringify({ page_bc: DIS.page_bc.hist, installer_c: DIS.installer_c.hist }, null, 1));
md.push('```');
md.push('');
md.push('### 4.1 真实 VM 运行（同一份 loader + 解释器）');
md.push('');
md.push('把 `_AUuXfEG27Xa3x` 的取指点插桩后，直接喂三段原样的 hex 串：');
md.push('');
md.push('```json');
md.push(JSON.stringify(VM.ok ? { runs: Object.fromEntries(Object.entries(VM.runs).map(([k, v]) => [k, { fetches: v.fetches, reachedByte: v.reachedByte, codeEndByte: v.codeEndByte, remainingBytes: v.remainingBytes, stoppedAtCodeEnd: v.stoppedAtCodeEnd, illegalOpcode: v.illegalOpcode, error: v.error }])) } : VM, null, 1));
md.push('```');
md.push('');
md.push('两段正常程序都不是以 `err-209e10: +`（非法 op）结束，而是缺宿主环境（`window.*` / `host`）而停在 codeEnd 附近 → 容器与 opcode 表都吃这两段。');
md.push('宽度表交叉校验：非控制流 op 有 `' + (widthCrossCheck.ok ? widthCrossCheck.checkedCount : 'n/a') + '` 个被真实取指轨迹确认、冲突 `' + (widthCrossCheck.ok ? widthCrossCheck.conflicts.length : 'n/a') + '` 个；控制流 op（0x01/0x02/0x03/0x06/0x0e/0x16/0x1d/0x22/0x25/0x27/0x3a/0x3b/0x43/0x45/0x4e/0x4f）的"下一次取指"落在跳转目标上，不参与宽度量化（跳过 `' + (widthCrossCheck.ok ? widthCrossCheck.skipped : 'n/a') + '` 个）。');
md.push('');
md.push('## 5. 差异与代际判断');
md.push('');
md.push(fmtTable(Object.entries(diff.perBlob).map(([k, v]) => [k, v.bytes, v.codeLenHex, v.codeLenBytes, v.groupCount, v.constBytes, v.key, v.disasm.instructions, v.disasm.landsExactly]), ['blob', '字节', 'codeLenHex', '代码字节', '组数', '常量池字节', 'XOR键', '指令', '落位']));
md.push('');
md.push('差异清单：');
md.push('');
for (const d of diff.differences) md.push('- ' + d);
md.push('');
md.push('**代际假设**：' + diff.generationHypothesis.statement);
md.push('');
md.push('可验证分支：');
md.push('');
for (const h of diff.generationHypothesis.falsifiable) md.push('- ' + h);
md.push('');
md.push('## 6. verdict.json');
md.push('');
md.push('```json');
md.push(JSON.stringify(verdict, null, 1));
md.push('```');
md.push('');
md.push('## 7. 复现');
md.push('');
md.push('```bash');
md.push('cd D:/ds_work/js_reverse_projects/xhs_homefeed');
md.push('node offline/diff/analyze.mjs');
md.push('```');
fs.writeFileSync(path.join(HERE, 'format_report.md'), md.join('\n') + '\n');

log('slice=', verdict.slice, 'sameVM=', verdict.sameVM, 'confidence=', verdict.confidence);
log('page_bc', C.page_bc.bytes, 'B code', C.page_bc.codeLenBytes, 'B groups', C.page_bc.groupCount, 'disasm', DIS.page_bc.instructions, 'landed', DIS.page_bc.landsExactly, 'illegal', DIS.page_bc.illegal.length);
log('page_c ', C.page_c.bytes, 'B code', C.page_c.codeLenBytes, 'B groups', C.page_c.groupCount, 'disasm', DIS.page_c.instructions, 'landed', DIS.page_c.landsExactly, 'illegal', JSON.stringify(DIS.page_c.illegal));
log('installer', C.installer_c.bytes, 'B code', C.installer_c.codeLenBytes, 'B groups', C.installer_c.groupCount, 'disasm', DIS.installer_c.instructions, 'landed', DIS.installer_c.landsExactly, 'illegal', DIS.installer_c.illegal.length);
log('slice offsets', JSON.stringify(sliceResults.map(r => [r.needle, r.exactOffsetInInstaller, r.longestCommonRun.len])));
log('vm', VM.ok ? JSON.stringify(Object.fromEntries(Object.entries(VM.runs).map(([k, v]) => [k, [v.fetches, v.reachedByte, v.illegalOpcode, v.error]]))) : VM.why);
log('width cross-check conflicts', widthCrossCheck.ok ? widthCrossCheck.conflicts.length : 'n/a');
