#!/usr/bin/env node
/**
 * disasm.mjs — mnsv2 字节码静态反汇编（不执行 payload）
 *
 *   node offline/vmprobe/disasm.mjs 0 90
 *   node offline/vmprobe/disasm.mjs 1000 1100
 *
 * 操作数种类（来自 _ace_30a6 表）：
 *   0 常量 undefined
 *   1 寄存器 _ace_beb2d[i]
 *   2 引用 (undefined)[i]
 *   3 window[d[i]]           ← 宿主全局读取
 *   4 常量 window
 *   5 引用 d[i]（d 表可写槽）
 *   6 常量 undefined（_0b80e._ace_bb0ab）
 *   7 局部变量 _ace_c21d9[i]（本构建里 isRef=0 → 恒为 0）
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:/ds_work/js_reverse_projects/xhs_homefeed';
const SRC = path.join(ROOT, 'samples/sdk/scripting_mnsv2.json');
const payload = JSON.parse(fs.readFileSync(SRC, 'utf8')).data.data;

// --- 取出指令数组 ---
const cfgStart = payload.indexOf('Nami()(window,') + 'Nami()(window,'.length;
const cfgEnd = payload.lastIndexOf(']});');
const j = JSON.parse(payload.slice(cfgStart, cfgEnd + 2));
const kk = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('');
const bytes = [];
for (let l = 0; l < j.b.length;) {
  const a = kk.indexOf(j.b.charAt(l++)), b = kk.indexOf(j.b.charAt(l++)), c = kk.indexOf(j.b.charAt(l++)), d = kk.indexOf(j.b.charAt(l++));
  bytes.push((a << 2) | (b >> 4));
  if (c != 64) bytes.push(((b & 15) << 4) | (c >> 2));
  if (d != 64) bytes.push(((c & 3) << 6) | d);
}
const text = Buffer.from(bytes).toString('utf8');
const codes = [];
for (let i = 0; i < text.length; i++) { const v = text.charCodeAt(i) - 1; codes.push((v + 65536) % 65536); }
const instrs = [];
for (let i = 0; i + 5 <= codes.length; i += 5) instrs.push(codes.slice(i, i + 5));

// --- 取出手柄表，给每个 opcode 起名 ---
const hs = payload.indexOf('var _ace_a5908 = [') + 'var _ace_a5908 = ['.length;
let i = hs, depth = 0, inStr = null, start = i, parts = [];
for (; i < payload.length; i++) {
  const ch = payload[i];
  if (inStr) { if (ch === '\\') i++; else if (ch === inStr) inStr = null; continue; }
  if (ch === '"' || ch === "'") { inStr = ch; continue; }
  if (ch === '(' || ch === '[' || ch === '{') depth++;
  else if (ch === ')' || ch === ']' || ch === '}') {
    depth--;
    if (depth < 0) { parts.push(payload.slice(start, i)); break; }
  } else if (ch === ',' && depth === 0) { parts.push(payload.slice(start, i)); start = i + 1; }
}
function label(src) {
  if (!src || !src.trim()) return 'HOLE';
  const s = src.replace(/\s+/g, ' ');
  // 抽取特征片段作为语义标签
  const m = [
    [/throw _ace_51303\.pop/, 'THROW'],
    [/func\.apply\(/, 'CALL'],
    [/Function\.prototype\.bind\.apply\(func/, 'NEW'],
    [/_ace_beb2d\[0\] = _ace_51303\[_ace_51303\.length - 1\]/, 'peek'],
    [/_ace_beb2d\[1\] = _ace_51303\.pop/, 'pop→r1'],
    [/_ace_beb2d\[4\] = _ace_dc015\.pop/, 'ret'],
    [/_ace_ba023\[p1\] = undefined/, 'scope[slot]=undef'],
    [/_ace_70553\(name, val\)/, 'local={}'],
    [/_ace_21d16\(name\)/, 'local.get'],
    [/_ace_014c\(\); ?_ace_0ca1a/, 'ENTER-scope'],
    [/_ace_1334\(\);return/, 'LEAVE-scope'],
    [/_ace_c45a0/, 'TRY'],
    [/_ace_a0ebc\.slice\(a, b \+ 1\)/, 'FUNC'],
    [/debugger/, 'NOP(debugger)'],
    [/_ace_dc015\.push/, 'save'],
    [/_ace_403bb\(\{\}/, 'push {}'],
    [/_ace_403bb\[\]/, ''],
  ];
  for (const [re, t] of m) if (t && re.test(s)) return t;
  const op = s.match(/_ace_7cd9c\(p0, p1\) ([-+*/%&|^]|<<|>>|>>>|===|!==|==|!=|<=|>=|<|>|&&|\|\||in) /);
  if (op) return 'op ' + op[1];
  if (/_ace_7cd9c\(p0, p1\) \?/.test(s)) return 'cond';
  if (/typeof _ace_7cd9c/.test(s)) return 'typeof';
  if (/^function \(p0, p1, p2, p3, p4, p5, p6\) \{_ace_403bb\(_ace_7cd9c\(p0, p1\), _ace_90b0, _ace_90b0, 0\);return \+\+p4; \}$/.test(s)) return 'push val';
  if (/!?_ace_2c26d\(_ace_beb2d\[0\]\)/.test(s)) return 'branch';
  if (/_ace_403bb\(!?_ace_7cd9c/.test(s)) return 'unop';
  return s.slice(0, 46).replace(/\n/g, ' ');
}

function fmtOperand(kind, val) {
  if (kind === 0) return 'undef';
  if (kind === 1) return 'r' + val;
  if (kind === 2) return 'undef[' + val + ']';
  if (kind === 3) return 'window[' + JSON.stringify(j.d[val]) + ']';
  if (kind === 4) return 'window';
  if (kind === 5) return 'd[' + val + ']=' + JSON.stringify(j.d[val]);
  if (kind === 6) return 'undef6';
  if (kind === 7) return 'loc' + val;
  return 'k' + kind + ':' + val;
}

const from = +(process.argv[2] ?? 0), to = +(process.argv[3] ?? 100);
console.log(`# instrs=${instrs.length} d.len=${j.d.length} opcodes used=${new Set(instrs.map(x => x[0])).size}`);
for (let pc = from; pc < Math.min(to, instrs.length); pc++) {
  const ins = instrs[pc];
  if (!ins) break;
  const nm = label(parts[ins[0]]);
  const ops = [fmtOperand(ins[1], ins[2]), fmtOperand(ins[3], ins[4])].join(' , ');
  console.log(String(pc).padStart(5) + '  [' + ins.join(',') + ']'.padEnd(6) + '  ' + nm.padEnd(16) + '  ' + ops);
}
