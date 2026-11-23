#!/usr/bin/env node
/**
 * map_call_site.mjs — 静态把 JSVMP 的 CALL 指令落回「常量池索引 → 具体字符串」
 *
 * 输入（由 extract_consts.mjs 产出）:
 *   consts/index.json, consts/<name>.rows.json, consts/<name>.d.json
 * 输出:
 *   每个 payload 的候选「宿主全局调用点」：pc / 指令 row / 操作数种类 / d[] 索引 / 还原出的名字 / argc
 *   同时把结果写到 consts/call_sites.json 便于复跑对比
 *
 * 用法:
 *   node extract_consts.mjs && node map_call_site.mjs
 *   node map_call_site.mjs --name scripting_mnsv2      # 只看一个
 *
 * 背景（指令编码，见 REPORT.md §A/§B）:
 *   row = [op, a1, a2, a3, a4]
 *   每个操作数是一个二元组 (kind, value)。kind 是操作数种类表的索引：
 *     1 = 寄存器 REG0         -> 累加器/结果寄存器
 *     3 = 作用域/标识符表按 id 查找
 *     4 = 全局按名字取        -> this/global[ d[value] ]
 *     5 = this（VM 的 global）
 *     6 = 常量池字面量        -> d[value]
 *   指令 25 = 造成员引用 ref(0, deref(a1,a2), deref(a3,a4), isRef=1)
 *   指令 28 = push 结果寄存器
 *   指令 24 = CALL: argc = deref(a1,a2)，被调者 = 栈顶 ref
 *   指令 8  = ADD: 结果 = deref(a1,a2) + deref(a3,a4)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'consts');

const KIND_ROLES = {
  0: 'UNDEF_PLACEHOLDER',
  1: 'REG (结果寄存器 be b2d[k])',
  2: 'ARGUMENTS (arguments[k])',
  3: 'SCOPE/IDENT-TABLE (按数字 id 查作用域链)',
  4: 'GLOBAL_BY_NAME (global[ d[k] ])',
  5: 'THIS (VM 的 global 对象)',
  6: 'POOL_LITERAL (d[k])',
  7: 'ARGUMENTS_OBJ',
  8: 'INTERNAL_MAP (c21d9[k])',
};

const argv = process.argv.slice(2);
let only = null;
for (let i = 0; i < argv.length; i++) if (argv[i] === '--name') only = argv[++i];

const index = JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8'));
const results = [];

for (const entry of index) {
  if (only && entry.file !== only) continue;
  const rows = JSON.parse(fs.readFileSync(path.join(OUT, entry.rowsPath), 'utf8'));
  const d = JSON.parse(fs.readFileSync(path.join(OUT, entry.dPath), 'utf8'));
  const CALL = entry.opcodes.CALL, PUSH = entry.opcodes.PUSH, NEW = entry.opcodes.NEW;
  const OP_MEMBER = 25, OP_ADD = 8;

  const resolve = (kind, val) => {
    if (kind === 6) return d[val];
    if (kind === 1 && val === 0) return 'REG0';
    return `<kind${kind}:${val}>`;
  };

  const sites = [];
  for (let pc = 0; pc < rows.length; pc++) {
    const r = rows[pc];
    if (r[0] !== CALL) continue;

    // 往回找 push -> 成员引用构造，允许中间夹 PUSH / 空操作
    let j = pc - 1, pushedAt = null, refAt = null;
    for (let back = 0; back < 6 && j >= 0; back++, j--) {
      if (rows[j][0] === PUSH && pushedAt === null) pushedAt = j;
      if (rows[j][0] === OP_MEMBER) { refAt = j; break; }
    }
    if (refAt === null) continue;

    const m = rows[refAt]; // [25, kOwner, vOwner, kKey, vKey]
    const ownerDesc = `${m[1]}:${m[2]} (${KIND_ROLES[m[1]] || '?'})`;
    const keyKind = m[3], keyVal = m[4];

    // key 来自累加器 => 往前收集紧邻的 ADD 链，逐字还原
    let name = null, chain = [];
    if (keyKind === 1) {
      let k = refAt - 1;
      while (k >= 0 && rows[k][0] === OP_ADD) { chain.unshift({ pc: k, row: rows[k] }); k--; }
      // 链首之前可能是「把首字符装进 REG0」的指令：46 = 结果寄存器 <- deref(a1,a2)
      let prefix = null;
      if (k >= 0 && (rows[k][0] === 46 || rows[k][0] === 18)) {
        const pr = rows[k];
        if (pr[1] === 6) prefix = { pc: k, row: pr, dIdx: pr[2], ch: d[pr[2]] };
      }
      let acc = '';
      for (const step of chain) {
        const [op, k1, v1, k3, v3] = step.row;
        if (k1 === 6) acc = String(d[v1]);
        else if (k1 !== 1) { acc = null; break; }
        if (k3 !== 6) { acc = null; break; }
        acc += String(d[v3]);
      }
      name = acc;
      if (prefix) { name = String(prefix.ch) + (acc === null ? '' : acc); chain.unshift(prefix); }
    } else if (keyKind === 6) {
      name = String(d[keyVal]);
    }

    const argc = resolve(r[1], r[2]);
    sites.push({
      callPc: pc,
      callRow: r,
      refPc: refAt,
      refRow: m,
      pushPc: pushedAt,
      owner: ownerDesc,
      keyKind,
      keyOperand: keyVal,
      keyFromPoolIndex: keyKind === 6 ? keyVal : null,
      name,
      argcOperand: { kind: r[1], value: r[2], poolIndex: r[1] === 6 ? r[2] : null, resolved: argc },
      chainLen: chain.length,
      chain: chain.map(s => ({ pc: s.pc, row: s.row, dIdx: s.row[4], ch: d[s.row[4]] })),
    });
  }

  // 只保留「名字是像标识符的串」的调用点（DOM 方法名也会命中，但名字来源不同）
  const named = sites.filter(s => typeof s.name === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s.name));
  const assembled = sites.filter(s => s.chainLen > 0 && typeof s.name === 'string');

  // 所有 shape 为 (4, dIdx) 的操作数 —— 即 global[ d[idx] ] 形式的全局引用
  const globalRefs = [];
  rows.forEach((r, pc) => {
    for (let slot = 1; slot <= 4; slot += 2) {
      if (r[slot] === 4 && typeof d[r[slot + 1]] === 'string') {
        globalRefs.push({ pc, row: r, dIdx: r[slot + 1], name: d[r[slot + 1]], op: r[0] });
      }
    }
  });
  const globalNames = [...new Set(globalRefs.map(g => g.name))];

  results.push({ payload: entry.file, source: entry.source, callOpcode: CALL, sitesTotal: sites.length,
    named, assembled, globalNames, globalRefs });
}

fs.writeFileSync(path.join(OUT, 'call_sites.json'), JSON.stringify(results, null, 2), 'utf8');

for (const r of results) {
  console.log(`\n===== ${r.payload}  (source: ${r.source})  CALL opcode = ${r.callOpcode} =====`);
  if (r.assembled.length) {
    console.log(`  逐字拼装名字的成员调用点 ${r.assembled.length} 个:`);
    for (const s of r.assembled) {
      console.log(`    name = ${JSON.stringify(s.name)}  argc = ${s.argcOperand.resolved}  owner = ${s.owner}`);
      console.log(`      chain pc ${s.chain[0].pc}..${s.chain[s.chain.length - 1].pc}, ref@${s.refPc}, call@${s.callPc}`);
      console.log(`      d[] 索引: ${JSON.stringify(s.chain.map(c => c.dIdx))}`);
      console.log(`      字符:     ${JSON.stringify(s.chain.map(c => c.ch).join(''))}`);
      console.log(`      argc 操作数: kind=${s.argcOperand.kind} poolIndex=${s.argcOperand.poolIndex} => ${JSON.stringify(s.argcOperand.resolved)}`);
    }
  } else {
    console.log('  (无逐字拼装的调用点)');
  }
  const poolNamed = r.named.filter(s => s.chainLen === 0).slice(0, 8).map(s => s.name);
  if (poolNamed.length) console.log(`  d[] 直取的成员名样本: ${JSON.stringify(poolNamed)}`);
  console.log(`  global[ d[idx] ] 形式的全局名 (${r.globalNames.length}): ${JSON.stringify(r.globalNames)}`);
}
console.log(`\nwrote ${path.join(OUT, 'call_sites.json')}`);
