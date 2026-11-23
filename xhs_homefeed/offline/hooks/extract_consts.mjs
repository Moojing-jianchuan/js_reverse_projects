#!/usr/bin/env node
/**
 * extract_consts.mjs — 从 xhs scripting_*.json 里抽出 JSVMP payload 的常量池
 *
 * 用法:
 *   node extract_consts.mjs                      # 处理 samples/sdk/scripting_*.json
 *   node extract_consts.mjs <payload.json> ...   # 指定文件
 *   node extract_consts.mjs --out DIR            # 指定输出目录 (默认 ./consts)
 *
 * 只读：不修改 samples/ 下任何文件。
 *
 * 已知结构（mnsv2 / sign / mns / sdt / fingerprint 同一族）：
 *   (function(){ function <Fn>() { ... return function (GLOBAL, CONSTS, U) {...} }
 *     <Fn>()(window, {"b":"<base64 字节码>", "d":[<混合常量池>], ...}); })();
 *
 *   - "b" : base64。经 payload 自带的 decode() 解出后 split('') 得到"字节流"，
 *           每 5 个一组 = 一条指令 [op, a1, a2, a3, a4]。
 *           注意 reduce 里是 `-1*1 + ch.charCodeAt()`，即真实指令值 = 字符码 - 1。
 *   - "d" : 混合常量池。下标 0..65 是一张 66 字符的字母表（混淆字符串逐字拼装用），
 *           其后是整数常量 / pc 跳转目标 / 少量标点与短串。
 *   - 老版本或别的模块可能出现 "p" / "q"（同样 base64），本脚本会一并抽出。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..'); // xhs_homefeed

function parseArgs(argv) {
  const out = { files: [], outDir: path.join(HERE, 'consts') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') out.outDir = path.resolve(argv[++i]);
    else out.files.push(a);
  }
  return out;
}

/** 在 payload 里定位 `Xxx()(window, { ... })` 的常量对象字面量，做括号配平 */
function findConstObject(src) {
  const m = /(\w+)\(\)\(window,\s*\{/.exec(src);
  if (!m) return null;
  const start = src.indexOf('{', m.index + m[1].length + 3);
  let depth = 0, i = start, inStr = false, esc = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return { text: src.slice(start, i), entry: m[1], offset: start };
}

/** 抽 payload 自带的 decode 函数源码（base64 -> 自定义 UTF-8 解码） */
function extractDecoder(src) {
  const i = src.indexOf('var decode=function');
  if (i < 0) throw new Error('decode() not found');
  const j = src.indexOf('var ', src.indexOf('return n(m.join(""))', i));
  return src.slice(i, j < 0 ? i + 4000 : j).replace(/;\s*$/, '');
}

/** 抓操作数种类表 _ace_30a6（前缀随机，用 `= [ _x, function (k) { ... } ]` 的形态定位） */
function extractKindTable(src) {
  const m = /var (\w+) = \[(\w+),function \(\w+\) \{return (\w+)\[\w+\];\}/.exec(src);
  if (!m) return null;
  const name = m[1];
  const start = src.indexOf('[');
  const open = src.indexOf('[', src.indexOf('var ' + name));
  let depth = 0, i = open, inStr = false, esc = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { i++; break; } }
  }
  const body = src.slice(open + 1, i - 1);
  // 顶层逗号切分
  const parts = [];
  let d2 = 0, last = 0, inStr2 = false, esc2 = false;
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (inStr2) {
      if (esc2) esc2 = false;
      else if (c === '\\') esc2 = true;
      else if (c === '"') inStr2 = false;
      continue;
    }
    if (c === '"') inStr2 = true;
    else if ('([{'.includes(c)) d2++;
    else if (')]}'.includes(c)) d2--;
    else if (c === ',' && d2 === 0) { parts.push(body.slice(last, k)); last = k + 1; }
  }
  parts.push(body.slice(last));
  return { name, entries: parts.map(p => p.trim()) };
}

/** 抓操作码处理器表（数组元素是 function(p0..p6)），用来定位 CALL / NEW opcode */
function extractOpcodeTable(src) {
  const m = /var (\w+) = \[function\(p0, p1, p2, p3, p4, p5, p6\)/.exec(src);
  if (!m) return null;
  const name = m[1];
  const open = src.indexOf('[', src.indexOf('var ' + name));
  let depth = 0, i = open, inStr = false, esc = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { i++; break; } }
  }
  const body = src.slice(open + 1, i - 1);
  const parts = [];
  let d2 = 0, last = 0, inStr2 = false, esc2 = false;
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (inStr2) {
      if (esc2) esc2 = false;
      else if (c === '\\') esc2 = true;
      else if (c === '"') inStr2 = false;
      continue;
    }
    if (c === '"') inStr2 = true;
    else if ('([{'.includes(c)) d2++;
    else if (')]}'.includes(c)) d2--;
    else if (c === ',' && d2 === 0) { parts.push(body.slice(last, k)); last = k + 1; }
  }
  parts.push(body.slice(last));
  return { name, entries: parts.map(p => p.trim()) };
}

function sameLineNumbers(text) {
  // 供报告引用：给出某个片段在 payload 单行源码中的字符偏移
  return text.length;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const files = args.files.length
    ? args.files.map(f => path.resolve(f))
    : fs.readdirSync(path.join(ROOT, 'samples', 'sdk'))
      .filter(f => /^scripting_.*\.json$/.test(f))
      .sort()
      .map(f => path.join(ROOT, 'samples', 'sdk', f));

  fs.mkdirSync(args.outDir, { recursive: true });
  const index = [];

  for (const file of files) {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const payload = j?.data?.data;
    if (typeof payload !== 'string' || !payload.includes('function')) {
      console.log(`skip ${path.basename(file)} (no payload)`);
      continue;
    }
    const co = findConstObject(payload);
    if (!co) { console.log(`skip ${path.basename(file)} (no const object)`); continue; }

    let consts;
    try { consts = JSON.parse(co.text); }
    catch (e) { console.log(`skip ${path.basename(file)} (const object not strict JSON: ${e.message})`); continue; }

    const decoderSrc = extractDecoder(payload);
    const decode = new Function(`${decoderSrc}; return decode;`)();
    const b = consts.b;
    const txt = typeof b === 'string' ? decode(b) : '';
    // 权威切分：payload 里是 `.split('').reduce(... push(-1*1 + charCodeAt()))`
    const units = [];
    for (let i = 0; i < txt.length; i++) units.push(txt.charCodeAt(i) - 1);
    const rows = [];
    for (let i = 0; i + 5 <= units.length; i += 5) rows.push(units.slice(i, i + 5));
    const tail = units.length % 5;

    const kindTable = extractKindTable(payload);
    const opTable = extractOpcodeTable(payload);

    const opcodes = {};
    if (opTable) {
      opTable.entries.forEach((body, idx) => {
        if (!body.includes('{')) return;
        if (body.includes('Function.prototype.bind.apply')) opcodes.NEW = idx;
        if (/func\.apply\(/.test(body)) opcodes.CALL = idx;
        if (body.includes('.push(') && body.includes('p0')) opcodes.PUSH = idx;
      });
    }

    const outName = path.basename(file).replace(/\.json$/, '');
    const d = consts.d || [];
    const record = {
      source: path.relative(ROOT, file).replace(/\\/g, '/'),
      payloadChars: payload.length,
      constObjectOffset: co.offset,
      entryFunction: co.entry,
      constKeys: Object.keys(consts),
      b64Chars: typeof b === 'string' ? b.length : 0,
      dLen: d.length,
      dAlphabet: d.slice(0, 66).filter(x => typeof x === 'string').join(''),
      dStrings: d.filter(x => typeof x === 'string'),
      dInts: d.filter(x => typeof x === 'number'),
      instructionCount: rows.length,
      trailingUnits: tail,
      opcodes,
      kindTable: kindTable ? { name: kindTable.name, count: kindTable.entries.length, entries: kindTable.entries } : null,
      otherB64Keys: Object.keys(consts).filter(k => k !== 'b' && typeof consts[k] === 'string'),
      rowsPath: '',
      dPath: '',
    };

    // 落盘
    const rowFile = path.join(args.outDir, `${outName}.rows.json`);
    const dFile = path.join(args.outDir, `${outName}.d.json`);
    fs.writeFileSync(rowFile, JSON.stringify(rows));
    fs.writeFileSync(dFile, JSON.stringify(d));
    record.rowsPath = path.relative(args.outDir, rowFile).replace(/\\/g, '/');
    record.dPath = path.relative(args.outDir, dFile).replace(/\\/g, '/');

    fs.writeFileSync(path.join(args.outDir, `${outName}.consts.json`), JSON.stringify(record, null, 2));
    index.push({ file: outName, ...record, rowsPath: record.rowsPath, dPath: record.dPath });
    console.log(`ok ${outName}: instr=${rows.length} d=${d.length} keys=[${Object.keys(consts)}] opcodes=${JSON.stringify(opcodes)}`);
  }

  fs.writeFileSync(path.join(args.outDir, 'index.json'), JSON.stringify(index, null, 2));
  console.log(`\nwrote ${index.length} entries -> ${args.outDir}`);
}

main();
